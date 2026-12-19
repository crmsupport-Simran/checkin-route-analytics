import test from 'node:test';
import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';
import { parseSecondaryOrdersBuffer } from '../src/services/supplementalParser.js';
import { calculateQ1Q3Reports, prepareQ1Q3ReportRows } from '../src/services/q1Q3ReportsService.js';
import { buildWeeklySalesPerformanceExportRows, calculateWeeklySalesPerformanceAddon } from '../src/services/weeklySalesPerformanceAddon.js';

function workbookBuffer(rows) {
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet(rows), 'Secondary Sales Report');
  return XLSX.write(book, { type: 'array', bookType: 'xlsx' });
}

function workbookWithBasicOrderValueInColumnV() {
  const headers = Array.from({ length: 22 }, (_, index) => `Unused ${index + 1}`);
  headers[0] = 'Date'; headers[1] = 'Order No'; headers[2] = 'Order Type'; headers[3] = 'Status'; headers[6] = 'Dealer ID'; headers[7] = 'Total Amount'; headers[21] = 'Basic order value';
  const values = Array(22).fill(''); values[0] = '01/10/2026'; values[1] = 'SO-V'; values[2] = 'VISIT ORDER'; values[3] = 'PENDING'; values[6] = 'R-1'; values[7] = 99999; values[21] = 321.5;
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([headers, values]), 'Secondary Sales Report');
  return XLSX.write(book, { type: 'array', bookType: 'xlsx' });
}

test('secondary order upload requires Basic Amount, Order Type, and Status and parses weekly order fields', () => {
  assert.throws(() => parseSecondaryOrdersBuffer(workbookBuffer([{ Date: '01/10/2026', 'Total Amount': 500 }])), /Basic Amount/);
  const parsed = parseSecondaryOrdersBuffer(workbookBuffer([
    { 'Order No': 'SO-1', 'Order Date': '01/10/2026', 'Basic Amount': '₹1,250.50', 'Total Amount': 99999, 'Employee Code': '101', 'Created By': 'Sales Person', 'Order Type': 'VISIT ORDER', Status: 'APPROVED', 'Dealer ID': 'R-1' },
    { 'Order No': 'SO-2', Date: '09/10/2026', 'Basic Amount': 750, 'Net Amount': 10000, 'Sales User': 'Employee B', 'Order Type': 'PHONE ORDER', Status: 'PENDING', 'Dealer ID': 'R-2' },
  ]));
  assert.equal(parsed.records.length, 2);
  assert.equal(parsed.records[0].salesUserName, 'Sales Person');
  assert.deepEqual(parsed.records.map((row) => [row.orderId, row.dateKey, row.basicAmount]), [
    ['SO-1', '2026-10-01', 1250.5], ['SO-2', '2026-10-09', 750],
  ]);
  assert.deepEqual(parsed.records.map((row) => [row.orderType, row.status, row.dealerId]), [
    ['VISIT ORDER', 'APPROVED', 'R-1'], ['PHONE ORDER', 'PENDING', 'R-2'],
  ]);
  assert.throws(() => parseSecondaryOrdersBuffer(workbookBuffer([{ 'Order No': 'SO-X', Date: '01/10/2026', 'Basic Amount': 1, 'Order Type': 'VISIT ORDER', Status: 'APPROVED' }])), /Dealer ID/);
});

test('Q.5 reads Basic order value from Excel column V and ignores Total Amount', () => {
  const parsed = parseSecondaryOrdersBuffer(workbookWithBasicOrderValueInColumnV());
  assert.equal(parsed.records[0].basicAmount, 321.5);
});

test('secondary-order weekly date uses Date Created and ignores its time component', () => {
  const parsed = parseSecondaryOrdersBuffer(workbookBuffer([
    { 'Order No': 'SO-1', 'Date Created': '01-10-2026 09:57:29', 'Basic order value': 125, 'Order Type': 'VISIT ORDER', Status: 'PENDING', 'Dealer ID': 'R-1' },
    { 'Order No': 'SO-2', 'Date Created': '08-10-2026 10:00:19', 'Basic order value': 250, 'Order Type': 'VISIT ORDER', Status: 'APPROVED', 'Dealer ID': 'R-2' },
  ]));
  assert.deepEqual(parsed.records.map((row) => row.dateKey), ['2026-10-01', '2026-10-08']);
});

test('weekly Q.4/Q.5 count approved or pending same-day Visit Orders matched to secondary Check-Ins', () => {
  const sourceRows = [
    { date: '01/10/2026', salesUserName: 'Senior', empId: '1', type: 'DEALER', typeId: 'R-1', designation: 'MANAGER-SALES', jointWorking: 'YES', jointWorkingName: 'BDO', jointWorkingDesignation: 'BUSINESS DEVELOPMENT OFFICER', designationSalesType: 'SECONDARY' },
    { date: '08/10/2026', salesUserName: 'Senior', empId: '1', type: 'DEALER', typeId: 'R-2', designation: 'MANAGER-SALES', jointWorking: 'YES', jointWorkingName: 'BDO', jointWorkingDesignation: 'BUSINESS DEVELOPMENT OFFICER', designationSalesType: 'SECONDARY' },
    { date: '09/10/2026', salesUserName: 'Senior', empId: '1', type: 'DEALER', typeId: 'R-3', designation: 'MANAGER-SALES', jointWorking: 'NO', designationSalesType: 'SECONDARY' },
  ];
  const prepared = prepareQ1Q3ReportRows(sourceRows);
  const existing = calculateQ1Q3Reports(prepared, '2026-10');
  const secondaryOrders = { records: [
    { sourceRow: 2, orderId: 'SO-1', dateKey: '2026-10-01', empId: '1', dealerId: 'R-1', orderType: 'VISIT ORDER', status: 'PENDING', basicAmount: 100 },
    { sourceRow: 3, orderId: 'SO-1', dateKey: '2026-10-01', empId: '1', dealerId: 'R-1', orderType: 'VISIT ORDER', status: 'APPROVED', basicAmount: 50 },
    { sourceRow: 4, orderId: 'SO-2', dateKey: '2026-10-08', empId: '1', dealerId: 'R-2', orderType: 'VISIT ORDER', status: 'APPROVED', basicAmount: 200 },
    { sourceRow: 5, orderId: 'SO-3', dateKey: '2026-10-08', empId: '1', dealerId: 'R-2', orderType: 'PHONE ORDER', status: 'PENDING', basicAmount: 400 },
    { sourceRow: 6, orderId: 'SO-4', dateKey: '2026-10-09', empId: '1', dealerId: 'R-3', orderType: 'VISIT ORDER', status: 'REJECTED', basicAmount: 500 },
    { sourceRow: 7, orderId: 'SO-5', dateKey: '2026-10-01', empId: '1', dealerId: 'R-99', orderType: 'VISIT ORDER', status: 'APPROVED', basicAmount: 600 },
    { sourceRow: 8, orderId: 'SO-6', dateKey: '2026-10-01', empId: '2', dealerId: 'R-1', orderType: 'VISIT ORDER', status: 'APPROVED', basicAmount: 700 },
  ] };
  const result = calculateWeeklySalesPerformanceAddon(prepared, '2026-10', existing, secondaryOrders);
  assert.deepEqual(result.actualByRow.orders, { week1: 2, week2: 1, week3: 0, week4: 0 });
  assert.deepEqual(result.actualByRow.orderAmount, { week1: 800, week2: 200, week3: 0, week4: 0 });
  assert.deepEqual(result.actualByRow.averageOrderValue, { week1: 400, week2: 200, week3: null, week4: null });
  const exported = buildWeeklySalesPerformanceExportRows(result);
  assert.equal(exported[4][2], 2);
  assert.equal(exported[5][2], 800);
});

test('SORD-173583 matches the BAM DEV check-in Dealer ID instead of the other same-day retailer', () => {
  const prepared = prepareQ1Q3ReportRows([
    { sourceIndex: 1574, date: '05-12-2026 16:44:16', salesUserName: 'Kunal', empId: '2526', type: 'DEALER', typeId: '58029', companyName: 'PUNJAB HARDWARE STORE AS MASSEWAL', designation: 'MANAGER-SALES', jointWorking: 'YES', jointWorkingName: 'BDO', jointWorkingDesignation: 'BUSINESS DEVELOPMENT OFFICER', designationSalesType: 'Secondary' },
    { sourceIndex: 1578, date: '05-12-2026 14:03:31', salesUserName: 'Kunal', empId: '2526', type: 'DEALER', typeId: '46291', companyName: 'BAM DEV TRADERS ( AS)', designation: 'MANAGER-SALES', jointWorking: 'YES', jointWorkingName: 'BDO', jointWorkingDesignation: 'BUSINESS DEVELOPMENT OFFICER', designationSalesType: 'Secondary' },
  ]);
  // The order is punched by the salesperson; the Joint Working check-in is under the SSP.
  const orders = { records: [{ sourceRow: 309, orderId: 'SORD-173583', dateKey: '2026-12-05', empId: '2777', dealerId: '46291', orderType: 'VISIT ORDER', status: 'PENDING', basicAmount: 15881 }] };
  const result = calculateWeeklySalesPerformanceAddon(prepared, '2026-12', null, orders);
  const match = result.matchedSecondaryOrdersByWeek.week1[0];
  assert.equal(result.actualByRow.orders.week1, 1);
  assert.equal(result.actualByRow.orderAmount.week1, 15881);
  assert.equal(match.orderId, 'SORD-173583');
  assert.equal(match.matchedCheckIn.sourceRow, 1580);
  assert.equal(match.matchedCheckIn.typeId, '46291');
  assert.equal(match.matchedCheckIn.companyName, 'BAM DEV TRADERS ( AS)');
});

test('converted inquiry orders match their same-day Joint Working counter by dealer contact details', () => {
  const prepared = prepareQ1Q3ReportRows([
    { sourceIndex: 0, date: '05-12-2026 11:00:00', salesUserName: 'Kunal', empId: '2526', type: 'ENQUIRY', typeId: 'ENQ-11597', companyName: 'Sri Nandi hardware', mobile: '9916061626', designation: 'MANAGER-SALES', jointWorking: 'YES', jointWorkingName: 'BDO', jointWorkingDesignation: 'BUSINESS DEVELOPMENT OFFICER', designationSalesType: 'Secondary' },
    { sourceIndex: 1, date: '05-12-2026 12:00:00', salesUserName: 'Kunal', empId: '2526', type: 'ENQUIRY', typeId: 'ENQ-11598', companyName: 'Other Counter', mobile: '9000000000', designation: 'MANAGER-SALES', jointWorking: 'YES', jointWorkingName: 'BDO', jointWorkingDesignation: 'BUSINESS DEVELOPMENT OFFICER', designationSalesType: 'Secondary' },
  ]);
  const orders = { records: [{ sourceRow: 2, orderId: 'SORD-175235', dateKey: '2026-12-05', empId: '2526', dealerId: 'RET-101350', companyName: 'SRI NANDI HARDWARE', mobile: '9916061626', address: 'Market Road', orderType: 'VISIT ORDER', status: 'PENDING', basicAmount: 8748 }] };
  const dealerMaster = [{ accountCode: 'RET-101350', companyName: 'Sri Nandi hardware', mobile: '9916061626', address: 'Market Road' }];
  const result = calculateWeeklySalesPerformanceAddon(prepared, '2026-12', null, orders, null, null, dealerMaster);
  const match = result.matchedSecondaryOrdersByWeek.week1[0];
  assert.equal(result.actualByRow.orders.week1, 1);
  assert.equal(result.actualByRow.orderAmount.week1, 8748);
  assert.equal(match.matchMethod, 'Inquiry: name + mobile + puncher');
  assert.equal(match.matchedCheckIn.typeId, 'ENQ-11597');
  assert.equal(match.matchedCheckIn.companyName, 'Sri Nandi hardware');
});

test('inquiry conversion requires normalized name, full mobile, same puncher and date; repeated inquiry IDs count once', () => {
  const base = { date: '05-12-2026', salesUserName: 'Manager A', empId: '100', designation: 'MANAGER-SALES',
    jointWorking: 'YES', jointWorkingName: 'Sales Person', jointWorkingDesignation: 'EXECUTIVE-SALES',
    type: 'ENQUIRY', companyName: 'Sri Nandi Hardware', mobile: '9916061626' };
  const prepared = prepareQ1Q3ReportRows([
    { ...base, sourceIndex: 0, typeId: 'ENQ-1' },
    { ...base, sourceIndex: 1, typeId: 'ENQ-2', companyName: 'SRI NANDI HARDWARE' },
  ]);
  const order = { orderId: 'SO-1', dateKey: '2026-12-05', dealerId: 'RET-1', companyName: 'Sri Nandi Hardware',
    mobile: '+91 9916061626', salesUserName: 'Sales Person', empId: '200', orderType: 'VISIT ORDER', status: 'PENDING', basicAmount: 1000 };
  const result = calculateWeeklySalesPerformanceAddon(prepared, '2026-12', null, { records: [
    order, { ...order }, { ...order, orderId: 'SO-2', mobile: '9000000000' },
    { ...order, orderId: 'SO-3', salesUserName: 'Other Person' },
    { ...order, orderId: 'SO-4', dateKey: '2026-12-06' },
  ] });
  assert.equal(result.actualByRow.orders.week1, 1);
  assert.equal(result.actualByRow.orderAmount.week1, 1000);
  assert.deepEqual(result.inquiryReviewByWeek.week1.map(row => row.orderId), ['SO-2', 'SO-3']);
});

test('same-day Joint Working counter qualifies when the order is punched by another employee or the check-in sales type differs', () => {
  const prepared = prepareQ1Q3ReportRows([
    { date: '06-10-2026', salesUserName: 'SSP', empId: '100', type: 'DEALER', typeId: 'R-9', companyName: 'Counter Nine', designation: 'MANAGER-SALES', jointWorking: 'YES', jointWorkingName: 'BDO', jointWorkingDesignation: 'BUSINESS DEVELOPMENT OFFICER', designationSalesType: 'Primary' },
  ]);
  const orders = { records: [{ orderId: 'SORD-9', dateKey: '2026-10-06', empId: '200', dealerId: 'R-9', orderType: 'VISIT ORDER', status: 'APPROVED', basicAmount: 4500 }] };
  const result = calculateWeeklySalesPerformanceAddon(prepared, '2026-10', null, orders);
  assert.equal(result.actualByRow.orders.week1, 1);
  assert.equal(result.actualByRow.orderAmount.week1, 4500);
  assert.equal(result.matchedSecondaryOrdersByWeek.week1[0].matchedCheckIn.empId, '100');
});

test('Q.4/Q.5 stay pending when no Secondary Order Report is loaded', () => {
  const prepared = prepareQ1Q3ReportRows([]);
  const result = calculateWeeklySalesPerformanceAddon(prepared, '2026-10', null, null);
  assert.equal(result.actualByRow.orders.week1, null);
  assert.equal(result.actualByRow.orderAmount.week1, null);
  assert.equal(buildWeeklySalesPerformanceExportRows(result)[4][2], 'UPLOAD SECONDARY ORDER REPORT');
  assert.equal(buildWeeklySalesPerformanceExportRows(result)[5][2], 'UPLOAD SECONDARY ORDER REPORT');
});
