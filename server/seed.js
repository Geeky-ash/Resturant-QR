// Starter data written on first run. Everything here is editable from /admin.
export function seed(newId) {
  const item = (category, name, price, description, extra = {}) => ({
    id: newId(5),
    category,
    name,
    price,
    description,
    veg: true,
    spicy: false,
    available: true,
    ...extra,
  });

  return {
    secret: newId(24),
    counter: 0,
    restaurant: {
      name: 'Saffron & Smoke',
      tagline: 'Tandoor kitchen · since 2009',
      currency: '₹',
    },
    tables: Array.from({ length: 8 }, (_, i) => ({
      id: newId(5),
      name: `Table ${i + 1}`,
      token: newId(9),
    })),
    items: [
      item('Small plates', 'Paneer tikka', 280, 'Hung-curd marinade, charred peppers, mint chutney.', { popular: true }),
      item('Small plates', 'Amritsari fish', 340, 'Ajwain-spiced batter, lemon, pickled onion.', { veg: false }),
      item('Small plates', 'Dahi ke kebab', 260, 'Crisp outside, cool hung curd inside.'),
      item('Small plates', 'Chicken 65', 310, 'Curry leaf, red chilli, fried hard.', { veg: false, spicy: true }),
      item('Tandoor', 'Murgh malai tikka', 380, 'Cream, cardamom, cheese — gentle heat.', { veg: false, popular: true }),
      item('Tandoor', 'Seekh kebab', 360, 'Minced lamb, green chilli, onion rings.', { veg: false, spicy: true }),
      item('Tandoor', 'Tandoori broccoli', 290, 'Mustard-cheese marinade, toasted almonds.'),
      item('Curries', 'Dal makhani', 290, 'Black lentils, slow-cooked overnight, white butter.', { popular: true }),
      item('Curries', 'Butter chicken', 420, 'Smoked tikka in tomato-fenugreek gravy.', { veg: false }),
      item('Curries', 'Laal maas', 480, 'Rajasthani mutton, mathania chilli.', { veg: false, spicy: true }),
      item('Curries', 'Palak paneer', 320, 'Blanched spinach, garlic tempering.'),
      item('Breads & rice', 'Butter naan', 70, 'From the tandoor wall.'),
      item('Breads & rice', 'Garlic naan', 90, 'Chopped garlic, coriander.'),
      item('Breads & rice', 'Laccha paratha', 80, 'Flaky, layered, wholewheat.'),
      item('Breads & rice', 'Jeera rice', 180, 'Basmati, cumin, ghee.'),
      item('Breads & rice', 'Chicken dum biryani', 440, 'Sealed pot, saffron, fried onion, raita.', { veg: false }),
      item('Sweet', 'Gulab jamun', 140, 'Two, warm, with rabri.'),
      item('Sweet', 'Kulfi falooda', 180, 'Malai kulfi, vermicelli, rose syrup.'),
      item('Drinks', 'Masala chaas', 90, 'Spiced buttermilk.'),
      item('Drinks', 'Sweet lassi', 120, 'Thick, chilled, cardamom.'),
      item('Drinks', 'Fresh lime soda', 100, 'Sweet, salted or mixed.'),
    ],
    orders: [],
  };
}
