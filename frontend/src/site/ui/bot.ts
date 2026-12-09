import type { MenuCategory, MenuItem } from '../types';

/**
 * The website assistant's brain: no AI and no server call. It recognises what the guest is
 * asking about from a few words (English, Hindi and Hinglish), and otherwise looks the words up
 * in the menu. Answers are written from the business's own details, so they are always true.
 */
export type BotTopic = 'track' | 'hours' | 'location' | 'veg' | 'menu' | 'book' | 'offers' | 'delivery' | 'contact' | 'parking' | 'rooms' | 'thanks' | 'hello';

const TOPICS: [BotTopic, RegExp][] = [
  // Before "where" (location): "where is my order" is about the order.
  ['track', /\b(track|tracking|my order|order status|where is my|kab aayega|kab aaega|kitna time)\b|ऑर्डर कहाँ|मेरा ऑर्डर|ट्रैक/i],
  ['thanks', /\b(thanks?|thank you|thx|dhanyavad|shukriya)\b|धन्यवाद|शुक्रिया/i],
  ['delivery', /\b(deliver|delivery|home delivery|takeaway|take away|parcel|pickup)\b|डिलीवरी|पार्सल/i],
  ['hours', /\b(time|timing|timings|hours?|open|opens|close|closes|closed|khula|khulta|band|kab)\b|समय|खुला|बंद|कब/i],
  ['location', /\b(where|location|address|map|direction|directions|kaha|kahan|reach)\b|पता|कहाँ|कहां|लोकेशन/i],
  ['parking', /\b(parking|park)\b|पार्किंग/i],
  ['veg', /\b(veg|vegetarian|jain|vegan|pure veg|shakahari)\b|शाकाहारी|जैन/i],
  ['rooms', /\b(room|rooms|stay|hotel|check.?in|check.?out)\b|कमरा|रूम/i],
  ['book', /\b(book|booking|reserve|reservation|table for|seat)\b|बुक|टेबल/i],
  ['offers', /\b(offers?|discount|coupon|deal|code|sale)\b|ऑफ़र|ऑफर|छूट/i],
  ['contact', /\b(call|phone|number|contact|whatsapp|talk|human|manager)\b|फ़ोन|फोन|नंबर|संपर्क/i],
  ['menu', /\b(menu|dishes|food|eat|khana|special|best|recommend|popular|price|rate)\b|मेन्यू|मेनू|खाना/i],
  ['hello', /^\s*(hi|hii+|hello|hey|namaste|namaskar|hola)\b|नमस्ते|नमस्कार/i],
];

export function topicOf(text: string): BotTopic | null {
  for (const [topic, re] of TOPICS) if (re.test(text)) return topic;
  return null;
}

const norm = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}\s]/gu, ' ');

/** Available dishes whose name (any language) or category matches the words typed, best first. */
export function findDishes(menu: MenuCategory[] | undefined, text: string, names: (i: MenuItem) => string[] = (i) => [i.name], limit = 4): MenuItem[] {
  const words = norm(text).split(/\s+/).filter((w) => w.length >= 3);
  if (!words.length || !menu) return [];
  const scored: { item: MenuItem; score: number }[] = [];
  for (const c of menu) {
    const cat = norm(c.name);
    for (const item of c.items) {
      if (!item.is_available) continue;
      const hay = norm(names(item).join(' '));
      let score = 0;
      for (const w of words) {
        if (hay.split(/\s+/).includes(w)) score += 3;
        else if (hay.includes(w)) score += 2;
        else if (cat.includes(w)) score += 1;
      }
      if (score > 0) scored.push({ item, score: score + (item.is_bestseller || item.is_chefs_special ? 0.5 : 0) });
    }
  }
  return scored.sort((a, b) => b.score - a.score).slice(0, limit).map((s) => s.item);
}

/** Bestsellers and chef's specials, then other dishes with a photo; for "what's good here?". */
export function recommend(menu: MenuCategory[] | undefined, vegOnly = false, limit = 4): MenuItem[] {
  const items = (menu ?? []).flatMap((c) => c.items).filter((i) => i.is_available && (!vegOnly || i.food_type === 'veg'));
  const rank = (i: MenuItem) => (i.is_bestseller || i.is_chefs_special ? 2 : 0) + (i.image ? 1 : 0);
  return [...items].sort((a, b) => rank(b) - rank(a)).slice(0, limit);
}
