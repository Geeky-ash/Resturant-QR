import fs from 'node:fs';
import path from 'node:path';
import type { Db, Item, Photo, PhotoCredit } from '../lib/types';

// Vinanti Restaurant & Bar, Panjim. Dishes and prices as listed on the restaurant's
// Justdial menu page (Dec 2026). Each dish points at a photo key in public/dishes;
// similar dishes share a photo until the restaurant uploads its own from /admin.
type Row = [name: string, price: number, photo: string];

const MENU: Record<string, Row[]> = {
  Starters: [
    ['Murgh Malai Kebab', 400, 'malai-kebab'],
    ['Murgh Tandoori', 350, 'tandoori-chicken'],
    ['Junglee Kebab', 400, 'chicken-tikka'],
    ['Murgh Angara', 400, 'chicken-tikka'],
    ['Murgh Banjara Kebab', 400, 'chicken-tikka'],
    ['Murgh Shola Kebab', 400, 'malai-kebab'],
    ['Chicken Lollipop', 350, 'lollipop'],
    ['Chicken 65', 390, 'chicken-65'],
    ['Chilli Chicken', 390, 'chilli-chicken'],
    ['Chilli Chicken Fry', 390, 'chilli-chicken'],
    ['Garlic Chicken', 390, 'chilli-chicken'],
    ['Chicken Manchurian', 390, 'chicken-manchurian'],
    ['Chicken Sukha', 390, 'chicken-sukka'],
    ['Prawns Chilli', 500, 'chilli-prawns'],
    ['Schezwan Prawns', 500, 'chilli-prawns'],
    ['Tandoori Paneer Tikka', 360, 'paneer-tikka'],
    ['Tandoori Paneer Malai Tikka', 380, 'paneer-tikka'],
    ['Tandoori Mushroom', 360, 'tandoori-mushroom'],
    ['Chilli Paneer', 350, 'chilli-paneer'],
    ['Gobi Manchurian', 300, 'gobi-manchurian'],
    ['Veg Crispy', 335, 'veg-crispy'],
    ['Mushroom Chilli', 335, 'chilli-mushroom'],
  ],
  'Soups & salads': [
    ['Cream Of Tomato Soup', 155, 'tomato-soup'],
    ['Veg Hot And Sour Soup', 155, 'hot-sour-soup'],
    ['Veg Manchow Soup', 155, 'manchow-soup'],
    ['Veg Sweet Corn Soup', 155, 'sweet-corn-soup'],
    ['Cream Of Mushroom Soup', 155, 'cream-soup'],
    ['Chicken Clear Soup', 175, 'clear-soup'],
    ['Cream Of Chicken Soup', 175, 'cream-soup'],
    ['Chicken Hot And Sour Soup', 175, 'hot-sour-soup'],
    ['Chicken Manchow Soup', 175, 'manchow-soup'],
    ['Chicken Noodles Soup', 175, 'noodle-soup'],
    ['Green Salad', 100, 'green-salad'],
    ['Cucumber Salad', 100, 'cucumber-salad'],
    ['Tandoori Salad', 100, 'tandoori-salad'],
  ],
  Snacks: [
    ['Chicken Bullets', 430, 'chicken-bullets'],
    ['Chonak Fry', 900, 'fish-fry'],
    ['Fingers Chips', 150, 'fries'],
  ],
  'Main course': [
    ['Murgh Makhanwala', 450, 'butter-chicken'],
    ['Murgh Kadhai', 460, 'kadai-chicken'],
    ['Murgh Lehsuni', 460, 'chicken-curry'],
    ['Murgh Hyderabadi', 460, 'chicken-curry'],
    ['Murgh Kolhapuri', 460, 'chicken-curry'],
    ['Murgh Peshawari', 460, 'chicken-curry'],
    ['Murgh Lazeez', 460, 'chicken-curry'],
    ['Murgh Mirch Masala', 460, 'chicken-curry'],
    ['Murgh Handi', 460, 'chicken-curry'],
    ['Murgh Patiala', 500, 'chicken-curry'],
    ['Murgh Maharaja', 460, 'chicken-curry'],
    ['Murgh Lahori', 460, 'chicken-curry'],
    ['Murgh Mughlai', 460, 'chicken-curry'],
    ['Murgh Shahjahani', 450, 'butter-chicken'],
    ['Mutton Rogan Josh', 550, 'rogan-josh'],
    ['Mutton Kolhapuri', 550, 'rogan-josh'],
    ['Prawns Curry', 500, 'prawn-curry'],
    ['Chonak Curry', 700, 'fish-curry'],
    ['Paneer Tikka Masala', 380, 'paneer-tikka-masala'],
    ['Paneer Butter Masala', 380, 'paneer-butter-masala'],
    ['Paneer Birbali', 400, 'paneer-tikka-masala'],
    ['Palak Paneer', 380, 'palak-paneer'],
    ['Kaju Curry', 400, 'kaju-curry'],
    ['Dhingri Matar', 380, 'mushroom-matar'],
    ['Veg Afghani', 380, 'veg-curry'],
    ['Veg Jaipuri', 380, 'veg-curry'],
    ['Veg Diwani Handi', 380, 'veg-curry'],
    ['Veg Jalfrezi', 380, 'veg-curry'],
    ['Veg Tawa', 380, 'veg-curry'],
    ['Veg Makhanwala', 380, 'veg-curry'],
    ['Veg Lehsuni', 380, 'veg-curry'],
    ['Veg Shola Shabnam', 380, 'veg-curry'],
    ['Yellow Dal Tadka', 300, 'dal-tadka'],
    ['Yellow Dal Fry', 280, 'dal-tadka'],
  ],
  Breads: [
    ['Roti', 60, 'roti'],
    ['Butter Roti', 70, 'roti'],
    ['Butter Naan', 85, 'naan'],
    ['Garlic Naan', 95, 'garlic-naan'],
    ['Butter Garlic Naan', 115, 'garlic-naan'],
    ['Cheese Naan', 115, 'cheese-naan'],
    ['Cheese Garlic Naan', 130, 'cheese-naan'],
    ['Butter Cheese Garlic Naan', 145, 'cheese-naan'],
  ],
  'Rice & biryani': [
    ['Chicken Biryani', 450, 'chicken-biryani'],
    ['Chicken Tikka Biryani', 480, 'chicken-biryani'],
    ['Prawns Biryani', 480, 'prawn-biryani'],
    ['Prawns Hyderabadi Biryani', 500, 'prawn-biryani'],
    ['Veg Biryani', 350, 'veg-biryani'],
    ['Veg Hyderabadi Biryani', 365, 'veg-biryani'],
    ['Chicken Pulao', 440, 'chicken-pulao'],
    ['Prawns Pulao', 450, 'chicken-pulao'],
    ['Fish Tawa Pulao', 500, 'chicken-pulao'],
    ['Veg Pulao', 340, 'veg-pulao'],
    ['Paneer Mushroom Pulao', 340, 'veg-pulao'],
    ['Jeera Rice', 280, 'jeera-rice'],
    ['Curd Rice', 280, 'curd-rice'],
    ['Basmati Rice', 150, 'plain-rice'],
    ['Plain Rice', 60, 'plain-rice'],
  ],
  'Noodles & fried rice': [
    ['Veg Hakka Noodles', 300, 'hakka-noodles'],
    ['Egg Hakka Noodles', 360, 'hakka-noodles'],
    ['Chicken Hakka Noodles', 380, 'hakka-noodles'],
    ['Prawns Hakka Noodles', 400, 'hakka-noodles'],
    ['Mixed Noodles', 450, 'hakka-noodles'],
    ['Veg Schezwan Noodles', 320, 'schezwan-noodles'],
    ['Chicken Schezwan Noodles', 390, 'schezwan-noodles'],
    ['Prawns Schezwan Noodles', 420, 'schezwan-noodles'],
    ['Veg Fried Rice', 300, 'fried-rice'],
    ['Mushroom Fried Rice', 330, 'fried-rice'],
    ['Egg Fried Rice', 340, 'fried-rice'],
    ['Chicken Fried Rice', 360, 'fried-rice'],
    ['Prawns Fried Rice', 380, 'fried-rice'],
    ['Mixed Fried Rice', 450, 'fried-rice'],
    ['Veg Schezwan Fried Rice', 320, 'schezwan-fried-rice'],
    ['Veg Triple Schezwan Fried Rice', 360, 'schezwan-fried-rice'],
    ['Chicken Schezwan Fried Rice', 370, 'schezwan-fried-rice'],
    ['Prawns Schezwan Fried Rice', 400, 'schezwan-fried-rice'],
    ['Chicken Triple Fried Rice', 420, 'schezwan-fried-rice'],
    ['Veg American Chopsuey', 380, 'chopsuey'],
    ['Chicken American Chopsuey', 420, 'chopsuey'],
  ],
  Beverages: [
    ['Ginger Ale', 100, 'ginger-ale'],
    ['Tonic Water', 100, 'tonic'],
    ['Kinley Mineral Water (1 litre)', 30, 'water'],
  ],
};

// Justdial marks veg/non-veg on only some rows, so infer it from the name.
// Junglee Kebab is marked non-veg there although its name doesn't say so.
const NON_VEG = /chicken|murgh|mutton|prawn|fish|egg|chonak|junglee|mixed (noodles|fried rice)/i;

function loadCredits(): Record<string, PhotoCredit> {
  const file = path.join(process.cwd(), 'public', 'dishes', 'credits.json');
  if (!fs.existsSync(file)) return {};
  return JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, PhotoCredit>;
}

export function seed(newId: (bytes?: number) => string): Omit<Db, 'version'> {
  const credits = loadCredits();
  const photoFor = (key: string): Photo | null =>
    credits[key] ? { src: `/dishes/${key}.webp`, credit: { creator: credits[key].creator, license: credits[key].license, url: credits[key].url } } : null;

  const items: Item[] = Object.entries(MENU).flatMap(([category, rows]) =>
    rows.map(([name, price, key]) => {
      const photo = photoFor(key);
      return {
        id: newId(5),
        category,
        name,
        price,
        description: '',
        veg: !NON_VEG.test(name),
        spicy: false,
        popular: false,
        available: true,
        halfPrice: null,
        drink: false,
        photo,
        stockPhoto: photo,
      };
    }),
  );

  return {
    secret: newId(24),
    counter: 0,
    billCounter: 0,
    restaurant: {
      name: 'Vinanti',
      tagline: 'Restaurant & Bar · Punjabi, Mughlai & Chinese',
      address: 'La Capital Hotel, 1st floor · Opposite the Ferry Point, M G Road, Panjim',
      currency: '₹',
      upiId: '',
      // Left at 0 until the owner sets it: restaurants on the GST composition scheme must not charge GST.
      gstRate: 0,
      gstInclusive: false,
      gstin: '',
      serviceRate: 0,
      confirmFirstOrder: true,
    },
    tables: Array.from({ length: 12 }, (_, i) => ({
      id: newId(5),
      name: `Table ${i + 1}`,
      token: newId(9),
      billId: newId(6),
      billOpenedAt: new Date().toISOString(),
    })),
    items,
    orders: [],
    bills: [],
  };
}
