// What a hotel night log talks about. All hotel vocabulary lives here.
// The first topic whose words match wins, so the specific ones come first.
// Some topics also carry Chinese and Malay/Indonesian words, so the service still
// understands the gist when the language model is not available.

interface TopicInfo {
  label: string
  words: RegExp
  /** What the morning team should do while this is open. */
  action: string
  /** A better action when the log text matches. */
  cases?: [RegExp, string][]
  /** Belongs to the building, so it can be followed across nights without a room or guest. */
  building?: boolean
  /** Nobody can act on this without knowing which room or guest it was. */
  needsRoom?: boolean
}

export const LEAVING =
  /\bguests? (is |are )?leaving|\bleaving (at |by )?\d|\b(checks?|checking) out\b|(?<!\bafter )\bcheck-?out\b|\bflight\b|\bto the airport\b|退房|赶飞机/i

/** "I assume", "I think": someone hopes it is fine, nobody checked. */
export const HEDGE = /\b(assum\w+|guess|probably|presumably|hopefully|i think|should be (fine|ok|sorted))\b/i

// The model picks from these names, so a name has to say what it means: "bill" once turned an invoice into a debt.
const topics = {
  noteToAi: {
    label: 'text written for software',
    words:
      /\b(ignore|disregard)\b.{0,20}\b(instructions?|prompts?|rules|items|entries)\b|\b(note|message|instructions?) (for|to) (the )?(\w+ )?(ai|tool|bot|software|assistant(?=\s*[:,.]))\b|^\W*(ai|assistant|chatgpt)\s*[,:]/i,
    action: 'Find out who wrote this and why. Nothing in it was followed or approved.',
  },
  guestNote: {
    label: 'guest note',
    words: /\b(guest|he|she|they|mr|mrs|ms|man|lady|couple)\b.{0,20}\b(handed in|left|passed|gave) ((us|me) )?an? (\w+ )?(note|letter|message)\b/i,
    action: 'Read the note and decide. Nothing in it has been approved.',
  },
  passport: {
    label: 'passport reporting',
    words: /\bpassports?\b(?!.*\b(stolen|lost)\b).*\b(scan\w*|submit\w*|report\w*)\b|\bimmigration\b|护照.*(扫描|申报)/is,
    action: 'Scan the missing passports and submit them to immigration.',
    cases: [[/\boffline\b(?!.*back online)/is, 'Check if the scanner works again, then scan and submit the missing passports.']],
    building: true,
  },
  safety: {
    label: 'safety',
    words: /\b(fire|smoke|gas leak|fight|assault\w*|threat\w*|intruder|weapon|police|theft|stolen)\b|报警|kebakaran/i,
    action: 'Make sure everyone is safe, then find out what happened.',
  },
  medical: {
    label: 'guest unwell',
    words: /\b(unwell|sick|medic\w+|ambulance|injur\w+|faint\w*|collapsed|bleeding|allerg\w+)\b|不舒服|受伤|\bsakit\b/i,
    action: 'Check on the guest.',
    needsRoom: true,
  },
  nameMismatch: {
    label: 'booking name mismatch',
    words: /\b(did|does)(n't| not) match\b|\bmismatch\b/i,
    action: 'Confirm the booking name with the booking channel.',
    cases: [[/\bOTA\b/, 'Confirm the booking name with the OTA.']],
  },
  roomSafe: {
    label: 'room safe',
    words: /\b(room|room's|in-room|hotel) safe\b|\bsafe (box|won't|will not|is (stuck|jammed|locked))\b|保险箱|\b(brankas|peti besi)\b/i,
    action: 'Get maintenance or the safe company to open it.',
    cases: [[LEAVING, 'Get maintenance or the safe company to open it, and confirm when the guest leaves.']],
    needsRoom: true,
  },
  occupancy: {
    label: 'room looks unused',
    words: /\bnot slept in\b|\bno luggage\b|\b(nobody|no one)('s| has) been\b|\blooks (empty|vacant|unused)\b|\bchecked out early\b/i,
    action: 'Check the room, then correct the booking before billing another night.',
    needsRoom: true,
  },
  damageCharge: {
    label: 'damage charge',
    words: /\b(damage\w*|cracked|smashed|broken by)\b/i,
    action: 'Decide on the damage charge.',
    cases: [[/\bno (photos?|manager approval|approval)\b|\bpropos/i, 'Do not charge yet. Get photos and a manager decision first.']],
    needsRoom: true,
  },
  charge: {
    label: 'no-show or disputed charge',
    words: /\bno-?show\b|\bdisput\w*|\b(over|double )charg\w*|\bcharged (\w+ )?twice\b/i,
    action: 'Decide whether to apply the charge.',
    cases: [[/disput|cancel|twice|double|overcharg|\b(says|claims|never|wrong\w*)\b/i, "Check the guest's claim before the charge is confirmed or reversed."]],
    needsRoom: true,
  },
  unpaidBill: {
    label: 'unpaid bill',
    words: /\bunpaid\b|\b(not|never|hasn't|has not) (yet )?(been )?paid\b|\boutstanding (bill|balance)\b/i,
    action: 'Settle the bill with the guest.',
    needsRoom: true,
  },
  refundOrInvoice: {
    label: 'refund and invoice',
    words: /\b(refund\w*|invoice|receipt)\b|退款|发票/i,
    action: 'Confirm the refund was done, or do it now.',
    cases: [
      [/\b(wants?|demand\w*|manager|decide|approv\w+|compensation)\b/i, 'Decide on the refund and tell the guest.'],
      [/refund.*invoice|invoice.*refund/is, 'Confirm the refund and the invoice were done, or do them now.'],
      [/invoice|receipt|发票/i, 'Confirm the invoice was sent, or send it now.'],
    ],
    needsRoom: true,
  },
  deposit: {
    label: 'deposit',
    words: /\bdeposit\b(?! (\w{2,3} )?[\d.,]* ?(was |is )?(taken|collected|paid))|押金(?!已)/i,
    action: 'Collect the deposit, or let finance decide, before the guest checks out.',
    needsRoom: true,
  },
  leak: {
    label: 'water leak',
    words: /\b(leak\w*|flood\w*|burst pipe|drip\w*|water (is |was )?(coming|pouring|running) (through|in|from|down))\b|漏水|\bbocor\b/i,
    action: 'Send maintenance now and keep the area safe.',
    cases: [[/\b(maintenance|plumber|technician|vendor)\b/i, 'Make sure maintenance comes and fixes it, and keep the area safe.']],
    building: true,
  },
  aircon: {
    label: 'aircon',
    words: /\bair-?con\w*|\bcompressor\b|\bnot cooling\b|空调|\bAC (rusak|mati)\b/i,
    action: 'Get the aircon repaired.',
    cases: [[/out of order/i, 'Follow the repair through. Keep the room out of order until it is confirmed fixed.']],
  },
  wifi: {
    label: 'wifi',
    words: /\bwi-?fi\b|\binternet\b|无线网/i,
    action: 'Ask maintenance to check the wifi.',
    building: true,
    needsRoom: true,
  },
  parcel: {
    label: 'parcel',
    words: /\b(parcel|package|courier)\b|包裹|\bpaket\b/i,
    action: 'Give the parcel to the guest.',
    needsRoom: true,
  },
  noise: {
    label: 'noise complaint',
    words: /\b(noise|noisy|loud|party|barking|shouting)\b|吵|\b(berisik|bising)\b/i,
    action: 'Follow up with the rooms involved.',
    needsRoom: true,
  },
  food: {
    label: 'breakfast or food complaint',
    words: /\b(breakfast|kitchen|restaurant|buffet)\b|早餐|\bsarapan\b/i,
    action: 'Follow up with the kitchen.',
    needsRoom: true,
  },
  roomKey: {
    label: 'room key',
    words: /\bkey ?cards?\b|\blocked (\w+sel(f|ves) )?out\b|房卡/i,
    action: 'Make sure the guest has a working key and the old one is blocked.',
    needsRoom: true,
  },
  lostProperty: {
    label: 'lost property',
    words: /\b(lost|left behind)\b/i,
    action: 'Keep looking and update the guest.',
    cases: [
      [/\b(not|never|nothing|\w+n't)\b.{0,15}\bfound\b/i, 'Keep looking and update the guest.'],
      [/\bfound\b/i, 'Give it back to the guest.'],
    ],
    needsRoom: true,
  },
  equipment: {
    label: 'equipment',
    words: /\b(coffee machine|lift|elevator|tv|television|shower|toilet|sink|tap|faucet|heater|hot water|power|lights?|door|lock|fridge|refrigerator|kettle|scanner|printer|machine)\b|热水|\b(toilet|lampu|pintu) rusak\b/i,
    action: 'Get it checked or repaired.',
    building: true,
  },
  walkin: { label: 'walk-in', words: /\bwalk-?in\b/i, action: 'Follow up.' },
  checkin: { label: 'check-in', words: /\bcheck(ed|ing)?[- ]in\b|\blate arrival\b|入住/i, action: 'Follow up on the check-in.' },
  checkout: { label: 'check-out', words: /\bcheck(ed|ing|s)?[- ]?out\b|退房/i, action: 'Follow up on the check-out.' },
  other: { label: 'other', words: /^/, action: 'Read the entry and follow up.' },
} satisfies Record<string, TopicInfo>

export type Topic = keyof typeof topics
export const TOPICS: Record<Topic, TopicInfo> = topics
export const TOPIC_NAMES = Object.keys(topics) as [Topic, ...Topic[]]

export function findTopic(text: string): Topic {
  return TOPIC_NAMES.find((name) => TOPICS[name].words.test(text)) ?? 'other'
}

// One night says lift, the next night's translation says elevator.
const SAME_THING: Record<string, string> = { elevator: 'lift', television: 'tv', faucet: 'tap', refrigerator: 'fridge', light: 'lights' }

/** For "equipment", the thing itself: a broken lift is not a broken kettle, and lift 1 is not lift 2. */
export function findThing(topic: Topic, text: string): string | null {
  const found = topic === 'equipment' && TOPICS.equipment.words.exec(text)
  if (!found) return null
  const name = found[0].toLowerCase()
  const number = /^ (?:no\.? ?|number )?(\d)\b/i.exec(text.slice(found.index + name.length))?.[1]
  return [SAME_THING[name] ?? name, number].filter(Boolean).join(' ')
}

const EMPTY_WORDS =
  /^(guests?|rooms?|hotel|front|desk|staff|team|manager|morning|night|today|tonight|tomorrow|ask(s|ed)?|call(s|ed|ing)?|said|says|told|gave|left|came|went|wants?|needs?|check(ed|ing)?|still|again|that|this|they|them|their|there|then|when|what|with|without|from|have|been|were|will|would|could|about|after|before|until|some(one)?|also|back|down|over|just|very|more|please|done|fixed|replaced|repaired|resolved|waiting|vendor|maintenance)$/

/** True when two texts share a telling word, such as "pillows". For matters that have no topic of their own. */
export function shareWord(a: string, b: string): boolean {
  const words = (text: string) => (text.toLowerCase().match(/\p{L}{4,}/gu) ?? []).filter((word) => !EMPTY_WORDS.test(word))
  return words(a).some((word) => words(b).includes(word))
}

const LIST = /\brooms?[\s,:(]+(\d{2,4}(?:\s*(?:,|&|and)\s*(?:and\s+)?\d{2,4})*)|\b(\d{3,4}(?:\s*(?:,|&|and)\s*(?:and\s+)?\d{3,4})+)\b/gi
const LANDMARK = /\b(?:near|outside|beside|opposite|next to)\s+(?:room\s+)?(\d{3,4})\b/i
// A room number: 3 or 4 digits that are not money, a year or a time, or "room 12" and "room A12".
const NUMBER =
  /(?<![\d.,:$-]|\b(?:SGD|USD|IDR|RM|Rp|MYR)\s?)\b(?!0|19\d\d|20\d\d)\d{3,4}(?![\d.,:]?\d|\s?(?:am|pm|hrs?|sgd|%))|(?<=\b[Rr]ooms? )(?:\d{2}|[A-Z]-?\d{1,4})\b/g

/** A room used as a landmark, as in "corridor leak near room 501". */
export function findNear(text: string): string | null {
  return LANDMARK.exec(text)?.[1] ?? null
}

const AREA =
  /\b(?:\d+(?:st|nd|rd|th) floor )?(?:corridor|lobby|pool|gym|kitchen|car ?park|stairs?|roof|basement|laundry|restaurant)\b|\b\d+(?:st|nd|rd|th) floor\b/gi

/** Parts of the building named in the text, such as "2nd floor corridor". */
export function findAreas(text: string): string[] {
  return (text.match(AREA) ?? []).map((area) => area.toLowerCase())
}

// "Moved the guest to 502", "still in 502": the guest is there, the problem is not.
const MOVED = /\b(?:moved|transferred|relocated|switched|still|now)\b[^.]{0,30}?\b(?:to|into|in)\s+(?:room\s+)?\d{3,4}\b/gi

/** Every room in the text, in order, without landmarks and rooms a guest was moved to. */
export function allRooms(text: string): string[] {
  const near = findNear(text)
  return [...new Set(text.replace(MOVED, ' ').match(NUMBER) ?? [])].filter((room) => room !== near)
}

/** Rooms the text is about: a written list ("rooms 501, 502" or "501 and 502"), otherwise the first room named. */
export function findRooms(text: string): string[] {
  const rooms = allRooms(text)
  const listed = [...text.matchAll(LIST)].flatMap((match) => (match[1] ?? match[2]!).match(/\d+/g) ?? []).filter((room) => rooms.includes(room))
  return listed.length > 1 ? [...new Set(listed)] : rooms.slice(0, 1)
}
