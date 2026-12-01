const XLSX = require('xlsx');

function formatDdMmYyyy(date) {
  const d = String(date.getDate()).padStart(2, '0');
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const y = date.getFullYear();
  return `${d}-${m}-${y}`;
}

function buildSampleWorkbookBuffer(baseDate = new Date()) {
  const sampleMeals = [
    {
      breakfast: 'Aloo Paratha, Curd, Pickle, Tea / Coffee',
      lunch: 'Rajma, Jeera Rice, Roti, Boondi Raita, Salad',
      snacks: 'Samosa, Mint Chutney, Masala Chai',
      dinner: 'Paneer Butter Masala, Dal Tadka, Tandoori Roti, Rice, Gulab Jamun',
    },
    {
      breakfast: 'Idli, Medu Vada, Sambar, Coconut Chutney, Coffee',
      lunch: 'Chole, Bhature / Roti, Pulao, Cucumber Salad',
      snacks: 'Veg Maggi, Lemon Tea',
      dinner: 'Mix Veg, Dal Fry, Chapati, Steamed Rice, Kheer',
    },
    {
      breakfast: 'Poha, Sev, Boiled Egg / Sprouts, Banana, Tea',
      lunch: 'Kadhi Pakora, Aloo Jeera, Rice, Roti, Papad',
      snacks: 'Bread Pakora, Tomato Ketchup, Tea',
      dinner: 'Palak Paneer, Masoor Dal, Roti, Jeera Rice, Ice Cream',
    },
    {
      breakfast: 'Masala Dosa, Sambar, Chutney, Milk / Tea',
      lunch: 'Dal Makhani, Veg Pulao, Roti, Aloo Gobi, Curd',
      snacks: 'Bhel Puri, Nimbu Pani',
      dinner: 'Kadhai Veg, Arhar Dal, Chapati, Rice, Fruit Custard',
    },
    {
      breakfast: 'Chole Kulche, Cornflakes & Milk, Tea / Coffee',
      lunch: 'Soya Curry, Dal Tadka, Rice, Roti, Green Salad',
      snacks: 'Veg Sandwich, Coffee',
      dinner: 'Shahi Paneer, Dal Fry, Butter Naan, Pulao, Rasmalai',
    },
    {
      breakfast: 'Pav Bhaji, Bread Butter, Boiled Egg / Banana, Tea',
      lunch: 'Veg Biryani, Mirchi Ka Salan, Raita, Fryums',
      snacks: 'Kachori, Tamarind Chutney, Masala Chai',
      dinner: 'Malai Kofta, Yellow Dal, Roti, Steamed Rice, Jalebi',
    },
    {
      breakfast: 'Puri Bhaji, Halwa, Milk / Tea',
      lunch: 'Special Thali: Matar Paneer, Dal Makhani, Pulao, Puri, Raita',
      snacks: 'Pasta / Noodles, Cold Coffee',
      dinner: 'Light Khichdi, Aloo Chokha, Papad, Pickle, Warm Milk',
    },
  ];

  const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const rows = [
    [
      'Date',
      'Day',
      'Breakfast (7:00 AM - 10:00 AM)',
      'Lunch (12:00 PM - 2:30 PM)',
      'Snacks (4:30 PM - 6:15 PM)',
      'Dinner (7:30 PM - 10:00 PM)',
    ],
  ];

  for (let i = 0; i < 7; i++) {
    const dt = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate() + i);
    const sample = sampleMeals[i % sampleMeals.length];
    rows.push([
      formatDdMmYyyy(dt),
      days[dt.getDay()],
      sample.breakfast,
      sample.lunch,
      sample.snacks,
      sample.dinner,
    ]);
  }

  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!cols'] = [
    { wch: 14 },
    { wch: 12 },
    { wch: 36 },
    { wch: 38 },
    { wch: 30 },
    { wch: 42 },
  ];
  XLSX.utils.book_append_sheet(wb, ws, 'Mess Menu');
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
}

module.exports = { buildSampleWorkbookBuffer };
