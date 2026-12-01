const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const XLSX = require('xlsx');

const { parseMenuWorkbook } = require('../lib/menuParser');
const { buildSampleWorkbookBuffer } = require('../lib/sampleWorkbook');
const { createApp } = require('../server');

const REAL_DEC_MENU_CSV = `,,,,
VEG & NON-VEG MESS MENU FOR THE MONTH OF DECEMBER,,,,
Day,Breakfast,Lunch,Snacks,Dinner
"Tue
1, 15, 29","Onion Dosa (15), Masala Dosa (1, 29) - 2 Pcs Std Size",Carrot & Cucumber Salad,Aloo Samosa 1 Big Pc,Beetroot & Carrot Salad
,Pav Bhaji,Roti,"Tomato Sauce, Salt Mirchi",Pulka
,Coconut Chutney,White Rice,Ginger Tea/Coffee/Milk,White Rice
,Mint Chutney,Chana Dal Punjabi,,Dal Makhani
,Brown Bread+Butter+Jam,Beetroot Tomato Rasam,,Kadamba Sambar
,Sprouts (1 small cup),Bisbele Bath,,Mushroom Biryani
,Tea/Coffee/Milk,Kakarakaya (Bitter Gourd) Fry,,Aloo Mutter Curry
,,Rajma Masala,,Dhaba Style Egg Bhurji (NV)
,,"Potato Chips (1, 29), Kara Boondi (15)",,Thick Curd
,,Dahi Vada,,Banana Fruit
,,Dosakaya Tomato Chutney,,Ginger Pickle
,,Ghee + Podi,,Milk + Cofee Powder
,,,,
"Sat
5, 19",Carrot Idly,Carrot & Cucumber Salad,Vada Pav 2 Pcs ,Beetroot & Carrot Salad
,Moong Dal Palak Tepla (Hand Made) 2 Pcs,Pulka,Mint Sauce ,Roti
,Tea/Coffee/Milk,White Rice,Cold Badam Milk 150 ml,White Rice
,,,,
,,,,
,MESS SERVICE INSTRUCTIONS,,,
,"1. Thick curd must be served as per the menu, either during lunch or dinner.
2. Fresh salad must be served every day as per the menu.",,,
,,,,
SPECIAL MESS MENU FOR THE MONTH OF DECEMBER,,,,
Day,Breakfast,Lunch,Snacks,Dinner
"Tue
1, 15, 29","Onion Dosa (15), Masala Dosa (1, 29) - 2 Pcs Std Size",Carrot & Cucumber Salad,Aloo Samosa 1 Big Pc,Beetroot & Carrot Salad
,Pomegranate Fresh Juice without Sugar,Dahi Vada,Ginger Tea/Coffee/Milk,Pulka
,,Makkan Peda,,Brocolli Soup
`;

test('parses real-world December multi-date + dual-section + instructions CSV', () => {
  const buf = Buffer.from(REAL_DEC_MENU_CSV, 'utf8');
  const parsed = parseMenuWorkbook(buf, { defaultYear: 2026, defaultMonth: 12 });

  assert.equal(parsed.sections.length, 1);
  assert.equal(parsed.sections[0].name, 'Veg / Non-Veg');

  // Instructions extracted separately without leaking into meals
  assert.equal(parsed.instructions.length, 2);
  assert.match(parsed.instructions[0], /Thick curd/i);

  const regularEntries = parsed.sections[0].entries;
  const dec1 = regularEntries.find((e) => e.date === '2026-12-01');
  const dec15 = regularEntries.find((e) => e.date === '2026-12-15');
  const dec29 = regularEntries.find((e) => e.date === '2026-12-29');

  assert.ok(dec1, '2026-12-01 should exist');
  assert.ok(dec15, '2026-12-15 should exist');
  assert.ok(dec29, '2026-12-29 should exist');
  assert.equal(dec1.dayName, 'Tuesday');

  // Day-specific dish resolution for 1 vs 15
  assert.ok(dec1.meals.breakfast.some((d) => /Masala Dosa/i.test(d)));
  assert.ok(!dec1.meals.breakfast.some((d) => /Onion Dosa/i.test(d)));
  assert.ok(dec15.meals.breakfast.some((d) => /Onion Dosa/i.test(d)));
  assert.ok(!dec15.meals.breakfast.some((d) => /Masala Dosa/i.test(d)));

  assert.ok(dec1.meals.lunch.includes('Potato Chips'));
  assert.ok(!dec1.meals.lunch.includes('Kara Boondi'));
  assert.ok(dec15.meals.lunch.includes('Kara Boondi'));

  assert.ok(dec1.meals.dinner.includes('Mushroom Biryani'));
  assert.ok(dec1.meals.dinner.includes('Dhaba Style Egg Bhurji (NV)'));

  // Special extras only include items not already in Veg / Non-Veg
  assert.deepEqual(dec1.specialExtras.breakfast, ['Pomegranate Fresh Juice without Sugar']);
  assert.deepEqual(dec1.specialExtras.lunch, ['Makkan Peda']);
  assert.deepEqual(dec1.specialExtras.snacks, []);
  assert.deepEqual(dec1.specialExtras.dinner, ['Brocolli Soup']);

  // Ensure instructions didn't leak into Saturday's meals
  const dec5 = regularEntries.find((e) => e.date === '2026-12-05');
  assert.ok(dec5);
  assert.ok(!dec5.meals.breakfast.some((d) => /Thick curd must be served/i.test(d)));
});

test('preserves "Fruit Custard with Apple, Pomegranate, Pineapple" as one dish', () => {
  const csv = [
    'Day,Breakfast,Lunch,Snacks,Dinner',
    '01-12-2026,Poha,Rice,"Tea","Fruit Custard with Apple, Pomegranate, Pineapple"',
  ].join('\n');
  const parsed = parseMenuWorkbook(Buffer.from(csv, 'utf8'));
  const dec1 = parsed.entries.find((e) => e.date === '2026-12-01');
  assert.ok(dec1);
  assert.deepEqual(dec1.meals.dinner, [
    'Fruit Custard with Apple, Pomegranate, Pineapple',
  ]);
});

test('parses sample workbook and custom meal timings', () => {
  const buffer = buildSampleWorkbookBuffer(new Date(2026, 11, 1));
  const parsed = parseMenuWorkbook(buffer);
  assert.equal(parsed.entries.length, 7);
  assert.equal(parsed.entries[0].date, '2026-12-01');
  assert.equal(parsed.mealWindows.dinner.start, '19:30');
  assert.equal(parsed.mealWindows.dinner.end, '22:00');
});

test('parses transposed Excel layout (days across columns, meals in rows)', () => {
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet([
    ['Meal', 'Monday', 'Tuesday'],
    ['Breakfast', 'Idli, Sambar', 'Aloo Paratha, Curd'],
    ['Lunch', 'Dal, Rice', 'Rajma, Rice'],
    ['Snacks', 'Samosa', 'Bhel'],
    ['Dinner', 'Roti, Paneer', 'Pulka, Dal Makhani'],
  ]);
  XLSX.utils.book_append_sheet(wb, ws, 'Weekly');
  const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });

  const parsed = parseMenuWorkbook(buf);
  assert.equal(parsed.entries.length, 2);
  const tue = parsed.entries.find((e) => e.dayName === 'Tuesday');
  assert.ok(tue);
  assert.deepEqual(tue.meals.dinner, ['Pulka', 'Dal Makhani']);
});

test('merges SPL Veg and SPL Non-Veg into Special while keeping Veg / Non-Veg separate', () => {
  const wb = XLSX.utils.book_new();
  const s1 = XLSX.utils.aoa_to_sheet([
    ['VEG/NON-VEG'],
    ['Day', 'Breakfast', 'Lunch', 'Snacks', 'Dinner'],
    ['01-12-2026', 'Poha', 'Dal Rice', 'Tea', 'Roti, Egg Curry'],
  ]);
  const s2 = XLSX.utils.aoa_to_sheet([
    ['SPL VEG'],
    ['Day', 'Breakfast', 'Lunch', 'Snacks', 'Dinner'],
    ['01-12-2026', 'Fresh Juice', 'Paneer Pulao', 'Samosa', 'Tomato Soup'],
  ]);
  const s3 = XLSX.utils.aoa_to_sheet([
    ['SPL NON-VEG'],
    ['Day', 'Breakfast', 'Lunch', 'Snacks', 'Dinner'],
    ['01-12-2026', 'Omelette', 'Chicken Biryani', 'Cutlet', 'Chicken Soup'],
  ]);
  XLSX.utils.book_append_sheet(wb, s1, 'Regular');
  XLSX.utils.book_append_sheet(wb, s2, 'SPL Veg');
  XLSX.utils.book_append_sheet(wb, s3, 'SPL Non-Veg');

  const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
  const parsed = parseMenuWorkbook(buf);

  assert.equal(parsed.sections.length, 1);
  assert.equal(parsed.sections[0].name, 'Veg / Non-Veg');

  const dec1 = parsed.sections[0].entries.find((e) => e.date === '2026-12-01');
  assert.ok(dec1);
  assert.deepEqual(dec1.meals.breakfast, ['Poha']);
  assert.deepEqual(dec1.specialExtras.breakfast, ['Fresh Juice', 'Omelette']);
  assert.deepEqual(dec1.specialExtras.dinner, ['Tomato Soup', 'Chicken Soup']);
});

test('API upload enforces .env access code and persists parsed menu', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mess-menu-test-'));
  const menuFile = path.join(tmpDir, 'menu.json');
  const app = createApp({
    menuFile,
    getExpectedCode: () => 'secret-mess-code',
  });

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // 1. Empty initially & healthcheck reflects hasMenu: false
    const health1 = await (await fetch(`${baseUrl}/api/health`)).json();
    assert.deepEqual(health1, { ok: true, hasMenu: false });

    const res1 = await fetch(`${baseUrl}/api/menu`);
    const data1 = await res1.json();
    assert.equal(data1.empty, true);

    const notFound = await fetch(`${baseUrl}/api/unknown`);
    assert.equal(notFound.status, 404);

    // 2. Wrong code rejected with 401
    const sampleBuf = buildSampleWorkbookBuffer(new Date(2026, 11, 1));
    const badForm = new FormData();
    badForm.append('code', 'wrong-code');
    badForm.append(
      'file',
      new Blob([sampleBuf], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      }),
      'menu.xlsx'
    );
    const resBad = await fetch(`${baseUrl}/api/upload`, {
      method: 'POST',
      body: badForm,
    });
    assert.equal(resBad.status, 401);

    // 3. Correct code accepted
    const goodForm = new FormData();
    goodForm.append('code', 'secret-mess-code');
    goodForm.append(
      'file',
      new Blob([sampleBuf], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      }),
      'menu.xlsx'
    );
    const resGood = await fetch(`${baseUrl}/api/upload`, {
      method: 'POST',
      body: goodForm,
    });
    assert.equal(resGood.status, 200);
    const goodBody = await resGood.json();
    assert.equal(goodBody.ok, true);
    assert.equal(goodBody.menu.entries.length, 7);

    // 4. Subsequent GET /api/menu returns stored menu & healthcheck reports hasMenu: true
    const health2 = await (await fetch(`${baseUrl}/api/health`)).json();
    assert.deepEqual(health2, { ok: true, hasMenu: true });

    const res2 = await fetch(`${baseUrl}/api/menu`);
    const data2 = await res2.json();
    assert.equal(data2.empty, false);
    assert.equal(data2.menu.entries[0].date, '2026-12-01');
  } finally {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
