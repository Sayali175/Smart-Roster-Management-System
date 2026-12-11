/* Realistic fictional sample dataset: 33 employees, 25 brands (20 single-owner = 80%), 4 pods. */
function sampleData() {
  const pods = [
    { id: 'pod1', name: 'Pod Alpha' }, { id: 'pod2', name: 'Pod Bravo' },
    { id: 'pod3', name: 'Pod Charlie' }, { id: 'pod4', name: 'Pod Delta' }
  ];
  const singles = ['Veda Naturals', 'Urban Loom', 'Brewbox Coffee', 'Nimbus Footwear', 'Saffron & Co', 'PetPlum', 'Glow Theory', 'Ironleaf Fitness', 'Mellow Home', 'Tilak Ethnic',
    'Dash Gadgets', 'Pure Pantry', 'Lumi Jewels', 'Kidoodle Toys', 'Aero Luggage', 'Zest Beverages', 'Sutra Yoga', 'Bloom Florals', 'Cobalt Watches', 'Terra Candles'];
  const multis = ['Farmgate Foods', 'StyleSutra Apparel', 'Halo Beauty', 'Voltcart Electronics', 'Nest & Knot Furnishing'];
  const names = ['Aarav Mehta', 'Diya Nair', 'Rohan Deshpande', 'Isha Kapoor', 'Kabir Singh', 'Meera Joshi', 'Arjun Reddy', 'Sneha Patil', 'Vihaan Shah', 'Ananya Iyer',
    'Rahul Verma', 'Pooja Kulkarni', 'Yash Malhotra', 'Tanvi Bhatt', 'Siddharth Rao', 'Neha Gupta', 'Aditya Chopra', 'Riya Sharma', 'Karan Bose', 'Priya Menon',
    'Omkar Jadhav', 'Shruti Pillai', 'Harsh Agarwal', 'Nikita Das', 'Varun Khanna', 'Sakshi More', 'Dev Thakkar', 'Ishaan Roy', 'Mansi Seth', 'Tejas Gokhale', 'Aisha Khan', 'Nitin Salvi', 'Lavanya Krishnan'];
  const tpl = [
    [['CS', '365']],
    [['CS', 'EXSH'], ['ACC', 'EXSH']],
    [['CS', 'EXH'], ['NDR', 'EXH']],
    [['CS', '365'], ['ACC', 'EXH'], ['NDR', 'EXSH']],
    [['CS', 'EXSH'], ['Retention', 'EXSH']]
  ];
  const brands = [], processes = [], employees = [];
  const mk = (pid, brandId, name, calendar, minCoverage = 1, dayOverrides = {}) => processes.push({ id: pid, brandId, name, calendar, minCoverage, dayOverrides });
  const emp = (i, podId, ids, extra = {}) => employees.push({ id: 'e' + String(i + 1).padStart(2, '0'), name: names[i], podId, processIds: ids, prefOff: [], cannotWork: [], ...extra });
  singles.forEach((b, i) => {
    const bid = 'b' + (i + 1); brands.push({ id: bid, name: b });
    const ids = tpl[i % 5].map(([n, cal], j) => { const pid = `${bid}p${j + 1}`; mk(pid, bid, n, cal); return pid; });
    emp(i, pods[i % 4].id, ids);
  });
  const M = (n) => { brands.push({ id: 'b' + n, name: multis[n - 21] }); return 'b' + n; };
  // Farmgate Foods (3): CS shared by two, Mondays need 2
  let b = M(21); mk(b + 'p1', b, 'CS', '365', 1, { 1: 2 }); mk(b + 'p2', b, 'ACC', 'EXH'); mk(b + 'p3', b, 'NDR', 'EXSH');
  emp(20, 'pod1', [b + 'p1']); emp(21, 'pod1', [b + 'p1', b + 'p3']); emp(22, 'pod1', [b + 'p2', b + 'p3']);
  // StyleSutra Apparel (3): CS needs 2 on weekdays out of 3 people
  b = M(22); mk(b + 'p1', b, 'CS', '365', 2, { 0: 1 }); mk(b + 'p2', b, 'ACC', 'EXH'); mk(b + 'p3', b, 'NDR', 'EXH');
  emp(23, 'pod2', [b + 'p1', b + 'p3']); emp(24, 'pod2', [b + 'p1']); emp(25, 'pod2', [b + 'p1', b + 'p2']);
  // Halo Beauty (2)
  b = M(23); mk(b + 'p1', b, 'CS', '365'); mk(b + 'p2', b, 'ACC', 'EXSH'); mk(b + 'p3', b, 'NDR', 'EXSH');
  emp(26, 'pod3', [b + 'p1', b + 'p3'], { prefOff: [0] }); emp(27, 'pod3', [b + 'p2', b + 'p3', b + 'p1']);
  // Voltcart Electronics (3)
  b = M(24); mk(b + 'p1', b, 'CS', '365'); mk(b + 'p2', b, 'Retention', 'EXH'); mk(b + 'p3', b, 'NDR', '365');
  emp(28, 'pod4', [b + 'p1'], { prefOff: [2, 3] }); emp(29, 'pod4', [b + 'p1', b + 'p3']); emp(30, 'pod4', [b + 'p2', b + 'p3'], { prefOff: [0, 6] });
  // Nest & Knot Furnishing (2) + floater from Pod Alpha
  b = M(25); mk(b + 'p1', b, 'CS', 'EXSH'); mk(b + 'p2', b, 'ACC', 'EXH'); mk(b + 'p3', b, 'NDR', 'EXSH');
  emp(31, 'pod1', [b + 'p1', b + 'p2']); emp(32, 'pod1', [b + 'p3']);
  employees.find(e => e.id === 'e20').processIds.push(b + 'p3'); // floater: Terra Candles + Nest & Knot NDR
  employees.find(e => e.id === 'e14').cannotWork = [0];       // part-time: never Sundays (Lumi Jewels CS is 365 -> needs backup)
  [['e02', [0, 6]], ['e05', [6]], ['e08', [0]], ['e11', [0, 6]], ['e17', [5, 6]], ['e19', [0]], ['e24', [6]]].forEach(([id, p]) => employees.find(e => e.id === id).prefOff = p);
  const leads = { pod1: 'e01', pod2: 'e02', pod3: 'e03', pod4: 'e04' };
  pods.forEach(p => p.leadId = leads[p.id]);
  const holidays = [
    { date: '2026-12-25', name: 'Christmas Day' }, { date: '2027-01-01', name: "New Year's Day" },
    { date: '2027-01-14', name: 'Makar Sankranti' }, { date: '2027-01-26', name: 'Republic Day' },
    { date: '2027-03-22', name: 'Holi' }
  ];
  let n = 0; const L = (empId, from, to, type = 'L', status = 'approved', note = '') => ({ id: 'lv' + (++n), empId, from, to, type, status, note });
  const leaves = [L('e03', '2027-01-12', '2027-01-13', 'L', 'approved', 'Family function'), L('e22', '2027-01-20', '2027-01-20'), L('e25', '2027-01-08', '2027-01-08', 'CO', 'approved', 'Comp-off for Dec 25 shift'),
    L('e09', '2027-01-25', '2027-01-27', 'L', 'approved', 'Travel'), L('e29', '2027-01-04', '2027-01-04'), L('e12', '2027-01-29', '2027-01-29', 'CO'), L('e05', '2027-01-18', '2027-01-19', 'L', 'pending', 'Awaiting approval')];
  return { v: 3, month: '2027-01', brands, processes, employees, pods, holidays, leaves, rosters: {}, log: [], settings: { maxConsecutive: 6, maxCovers: 2 } };
}
