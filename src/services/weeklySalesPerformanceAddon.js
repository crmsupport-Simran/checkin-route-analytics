import { Q1_Q3_REPORT_DESIGNATION_RULES } from './q1Q3ReportsService.js';

export const WEEKLY_SALES_PERFORMANCE_ROWS = Object.freeze([
  { key: 'ssp', label: 'TOTAL NO. OF SSP (SENIOR SALES PERSON)', plan: 55, actualSource: 'Unique Manager + Territory employees with Joint Working = YES' },
  { key: 'jointDays', label: 'TOTAL DAYS OF JOINT WORKING', plan: 165, actualSource: 'Unique Manager + Territory employee/date pairs represented by qualifying Q.2 Check-Ins' },
  { key: 'retailersVisited', label: 'NO. OF RETAILERS VISITED', plan: 990, actualSource: 'Q.2 · Manager + Territory Joint Working KPI' },
  { key: 'orders', label: 'NO. OF ORDERS RECEIVED FROM THE RETAILER VISITED', plan: 495, actualSource: 'Unique Visit Order ID · same-day Manager/Territory + Executive/BDO Joint Working counter in either direction' },
  { key: 'orderAmount', label: 'TOTAL ORDER AMOUNT', plan: 9900000, actualSource: 'Basic Order Value once per unique qualifying Manager/Territory + Executive/BDO Visit Order in either direction' },
  { key: 'averageOrderValue', label: 'AVERAGE ORDER VALUE', plan: 10000, actualSource: 'Calculated · Total Order Amount ÷ No. of Orders Received' },
  { key: 'retainedRetailers', label: 'OLD RETAILER RETAINED', plan: 55, actualSource: 'Manual actual' },
  { key: 'newRetailers', label: 'NEW RETAILER ADDED', plan: 55, actualSource: 'NCOT Report · unique dealer created after same-day Check-In · Joint Working = YES; manual fallback' },
]);

export const WEEKLY_SALES_PERFORMANCE_STORAGE_KEY = 'weekly-sales-performance-manual-actuals-v1';
export const WEEKLY_SALES_PLAN_STORAGE_KEY = 'weekly-sales-performance-plan-overrides-v1';
export const WEEKLY_SALES_PERFORMANCE_WEEKS = Object.freeze([
  { key: 'week1', label: 'WEEK-1 (1–7)' },
  { key: 'week2', label: 'WEEK-2 (8–15)' },
  { key: 'week3', label: 'WEEK-3 (16–23)' },
  { key: 'week4', label: 'WEEK-4 (24–month end)' },
]);

export function getWeeklySalesPlanMonthOptions(dataMonths = [], now = new Date(), futureMonths = 12) {
  const currentMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const validDataMonths = dataMonths.filter((month) => /^\d{4}-(0[1-9]|1[0-2])$/.test(month));
  const lastAvailableMonth = [...validDataMonths, currentMonth].sort().at(-1) || currentMonth;
  const [year, month] = lastAvailableMonth.split('-').map(Number);
  const futureOptions = Array.from({ length: Math.max(0, futureMonths) + 1 }, (_, index) => {
    const date = new Date(year, month - 1 + index, 1);
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
  });
  return [...new Set([...validDataMonths, ...futureOptions])].sort();
}

export function saveWeeklySalesPlanOverrides(currentOverrides = {}, month, monthPlans) {
  return { ...currentOverrides, [month]: monthPlans };
}

const normalize = (value) => String(value ?? '').trim().replace(/\s+/g, ' ').toLocaleUpperCase();
const normalizeOrderToken = (value) => normalize(value).replace(/[^A-Z0-9]/g, '');
const isAcceptedVisitOrder = (record) => normalizeOrderToken(record?.orderType) === 'VISITORDER'
  && ['APPROVED', 'PENDING'].includes(normalizeOrderToken(record?.status));
const contactKey = (value) => String(value ?? '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLocaleUpperCase().replace(/[^A-Z0-9]/g, '');
const phoneKey = (value) => { const digits = String(value ?? '').replace(/\D/g, ''); return digits.length >= 10 ? digits.slice(-10) : digits; };
const dealerCodeKey = (value) => normalizeOrderToken(value);
function contactMatch(order, checkIn, dealerMasterById) {
  const orderDealer = dealerMasterById.get(dealerCodeKey(order.dealerId));
  const checkInDealer = normalize(checkIn.type) === 'DEALER' ? dealerMasterById.get(dealerCodeKey(checkIn.typeId)) : null;
  const orderName = contactKey(orderDealer?.companyName || order.companyName);
  const checkInName = contactKey(checkInDealer?.companyName || checkIn.companyName);
  const orderMobile = phoneKey(orderDealer?.mobile || order.mobile);
  const checkInMobile = phoneKey(checkInDealer?.mobile || checkIn.mobile);
  const orderAddress = contactKey(orderDealer?.address || order.address);
  const checkInAddress = contactKey(checkInDealer?.address || checkIn.address || checkIn.checkInLocation);
  const nameMatch = Boolean(orderName && checkInName && orderName === checkInName);
  const phoneMatch = Boolean(orderMobile && checkInMobile && orderMobile === checkInMobile);
  const addressMatch = Boolean(orderAddress && checkInAddress && orderAddress.length >= 12
    && (orderAddress === checkInAddress || orderAddress.includes(checkInAddress) || checkInAddress.includes(orderAddress)));
  const pincodeMatch = Boolean(contactKey(orderDealer?.pincode || order.pincode)
    && contactKey(checkInDealer?.pincode || checkIn.pincode)
    && contactKey(orderDealer?.pincode || order.pincode) === contactKey(checkInDealer?.pincode || checkIn.pincode));
  const locationMatch = Boolean(contactKey(orderDealer?.city || order.city)
    && contactKey(checkInDealer?.city || checkIn.city)
    && contactKey(orderDealer?.city || order.city) === contactKey(checkInDealer?.city || checkIn.city));
  const regionMatch = Boolean((contactKey(orderDealer?.district || order.district)
    && contactKey(checkInDealer?.district || checkIn.district)
    && contactKey(orderDealer?.district || order.district) === contactKey(checkInDealer?.district || checkIn.district))
    || (contactKey(orderDealer?.state || order.state)
      && contactKey(checkInDealer?.state || checkIn.stateName)
      && contactKey(orderDealer?.state || order.state) === contactKey(checkInDealer?.state || checkIn.stateName)));
  const hasConflictingPhones = orderMobile && checkInMobile && !phoneMatch;
  const matched = hasConflictingPhones ? nameMatch && addressMatch
    : phoneMatch || nameMatch || (addressMatch && (pincodeMatch || locationMatch || regionMatch));
  if (!matched) return null;
  return { score: (phoneMatch ? 100 : 0) + (nameMatch ? 50 : 0) + (addressMatch ? 20 : 0) + (pincodeMatch ? 5 : 0) + (locationMatch ? 2 : 0), method: phoneMatch ? 'Dealer contact: mobile' : nameMatch ? 'Dealer contact: name' : 'Dealer contact: address and location' };
}
function matchOrderToCheckIn(order, candidates, dealerMasterById) {
  const exact = candidates.filter((checkIn) => normalize(checkIn.type) === 'DEALER'
    && dealerCodeKey(checkIn.typeId) && dealerCodeKey(checkIn.typeId) === dealerCodeKey(order.dealerId));
  if (exact.length) return { checkIn: exact[0], method: 'Dealer ID / Type ID' };
  // Contact matching is reserved for inquiries converted into dealers.
  // Different existing dealer IDs must never be joined by a similar name.
  const scored = candidates.filter((checkIn) => ['ENQUIRY', 'INQUIRY'].includes(normalize(checkIn.type)))
    .map((checkIn) => ({ checkIn, match: contactMatch(order, checkIn, dealerMasterById) })).filter(({ match }) => match);
  if (!scored.length) return null;
  const bestScore = Math.max(...scored.map(({ match }) => match.score));
  const best = scored.filter(({ match }) => match.score === bestScore);
  const uniqueCounters = new Set(best.map(({ checkIn }) => dealerCodeKey(checkIn.typeId) || `${contactKey(checkIn.companyName)}|${phoneKey(checkIn.mobile)}`));
  return uniqueCounters.size === 1 ? { checkIn: best[0].checkIn, method: best[0].match.method } : null;
}

/** Reconcile distinct counters and orders without discarding separate orders. */
export function buildWeeklyOrderReconciliation(matchedByWeek = {}) {
  return WEEKLY_SALES_PERFORMANCE_WEEKS.map(({ key, label }) => {
    const orders = matchedByWeek[key] || [];
    const counterDays = new Map();
    const zones = new Map();
    const counterKey = (order) => dealerCodeKey(order.dealerId)
      || `CONTACT:${contactKey(order.companyName)}|${phoneKey(order.mobile)}`;
    for (const order of orders) {
      const counter = counterKey(order);
      const day = `${order.dateKey}|${counter}`;
      counterDays.set(day, (counterDays.get(day) || 0) + 1);
      const zone = order.matchedCheckIn?.zonalManager || '(Unassigned)';
      const group = zones.get(zone) || { zone, counters: new Set(), days: new Set(), orderCount: 0, amount: 0, missingAmount: false };
      group.counters.add(counter);
      group.days.add(day);
      group.orderCount += 1;
      if (order.basicAmount == null || !Number.isFinite(Number(order.basicAmount))) group.missingAmount = true;
      else group.amount += Number(order.basicAmount);
      zones.set(zone, group);
    }
    return {
      key, label,
      zones: [...zones.values()].map((group) => ({
        zone: group.zone, counters: group.counters.size, counterDays: group.days.size,
        orderCount: group.orderCount, amount: group.missingAmount ? null : group.amount,
      })).sort((a, b) => a.zone.localeCompare(b.zone)),
      detail: orders.map((order) => {
        const count = counterDays.get(`${order.dateKey}|${counterKey(order)}`);
        return {
          week: label, date: order.dateKey, zone: order.matchedCheckIn?.zonalManager || '(Unassigned)',
          dealerId: order.dealerId, company: order.companyName, orderId: order.orderId,
          basicAmount: order.basicAmount, orderSourceRow: order.sourceRow,
          checkInSourceRow: order.matchedCheckIn?.sourceRow, matchMethod: order.matchMethod,
          checkInEmployee: order.matchedCheckIn?.salesUserName,
          checkInDesignation: order.matchedCheckIn?.designation,
          jointWorkingName: order.matchedCheckIn?.seniorName,
          jointWorkingDesignation: order.matchedCheckIn?.jointWorkingDesignation,
          ordersOnCounterDay: count,
        };
      }),
    };
  });
}
const roundUpToWhole = (value) => value === 0 ? 0 : Math.ceil(value - Number.EPSILON * Math.max(1, Math.abs(value)));
const allowedSenior = new Set(Q1_Q3_REPORT_DESIGNATION_RULES.managerTsoTsiTsm.map(normalize));
const allowedJointPartner = new Set(Q1_Q3_REPORT_DESIGNATION_RULES.executiveBdo.map(normalize));
const designationTokens = (value) => normalize(value).split(',').map(normalize).filter(Boolean);
export function isWeeklyOrderJointWorkingEligible(row) {
  const employee = designationTokens(row?.designation);
  const partner = designationTokens(row?.jointWorkingDesignation);
  if (row?.jointWorking !== 'YES' || !row?.seniorName || !employee.length) return false;
  const managerWithExecutive = employee.every((value) => allowedSenior.has(value))
    && partner.some((value) => allowedJointPartner.has(value));
  const executiveWithManager = employee.every((value) => allowedJointPartner.has(value))
    && partner.some((value) => allowedSenior.has(value));
  return managerWithExecutive || executiveWithManager;
}

export function getWeeklySalesPerformanceBucket(dateKey, selectedMonth) {
  const match = String(dateKey ?? '').match(/^(\d{4}-\d{2})-(\d{2})$/);
  if (!match || match[1] !== selectedMonth) return null;
  const day = Number(match[2]);
  const lastDay = new Date(Number(selectedMonth.slice(0, 4)), Number(selectedMonth.slice(5, 7)), 0).getDate();
  if (day < 1 || day > lastDay) return null;
  if (day <= 7) return 'week1';
  if (day <= 15) return 'week2';
  if (day <= 23) return 'week3';
  return 'week4';
}

function newWeekSets() {
  return Object.fromEntries(WEEKLY_SALES_PERFORMANCE_WEEKS.map(({ key }) => [key, new Set()]));
}

export function buildWeeklyJointDaysAudit(prepared, month, addon) {
  const rawRows = [];
  const q2Rows = addon?.q2SourceRowsByBucket || {};
  const sourceByRow = new Map((prepared.rowsByMonth?.get(month) || []).map((row) => [row.sourceRow, row]));
  for (const week of WEEKLY_SALES_PERFORMANCE_WEEKS) {
    const seenPairs = new Set();
    const rows = q2Rows[week.key] || [];
    for (const source of rows) {
      const row = sourceByRow.get(source.sourceRow) || source;
      const identity = row.empId ? `ID:${normalize(row.empId)}` : `NAME:${normalize(row.salesUserName || source.employee)}`;
      if (!identity.replace('NAME:', '')) continue;
      const dateKey = row.dateKey || source.date;
      const pairKey = `${identity}|${dateKey}`;
      const previouslyCounted = seenPairs.has(pairKey);
      seenPairs.add(pairKey);
      rawRows.push({
        week: week.label,
        weekKey: week.key,
        weekActual: addon?.actualByRow?.jointDays?.[week.key] ?? seenPairs.size,
        uniqueEmployeeDatePairContribution: previouslyCounted ? 0 : 1,
        sourceRowsForPair: rows.filter((candidate) => {
          const candidateRow = sourceByRow.get(candidate.sourceRow) || candidate;
          const candidateIdentity = candidateRow.empId ? `ID:${normalize(candidateRow.empId)}` : `NAME:${normalize(candidateRow.salesUserName || candidate.employee)}`;
          return candidateIdentity === identity && (candidateRow.dateKey || candidate.date) === dateKey;
        }).length,
        pairKey,
        date: row.dateLabel || row.dateKey || source.date,
        dateKey,
        employee: row.salesUserName || source.employee,
        employeeId: row.empId || source.empId,
        employeeDesignation: row.designationLabel || row.designation || source.managerDesignation,
        jointWorking: row.jointWorkingLabel || row.jointWorking,
        jointWorkingName: row.seniorLabel || row.seniorName || source.jointWorkingName || '',
        jointWorkingDesignation: row.jointWorkingDesignationLabel || row.jointWorkingDesignation || source.juniorDesignation || '',
        type: row.typeLabel || row.type || source.type || '',
        designationSalesType: row.designationSalesTypeLabel || row.designationSalesType || '',
        sourceRow: row.sourceRow || source.sourceRow,
      });
    }
  }
  return rawRows.sort((a, b) => a.weekKey.localeCompare(b.weekKey) || a.dateKey.localeCompare(b.dateKey) || a.employee.localeCompare(b.employee) || a.sourceRow - b.sourceRow);
}

export const WEEKLY_ACTUAL_AUDIT_COLUMNS = Object.freeze([
  'Record Type', 'KPI', 'Week', 'Reported Weekly Actual', 'Source Row', 'Date', 'Sales User', 'Employee ID', 'Sales User Designation',
  'Joint Working', 'Joint Working Name', 'Joint Working Designation', 'Type', 'Type ID', 'Designation Sales Type',
  'Secondary Order Count', 'Basic Order Value', 'Secondary Order Source Row', 'Check-In Source Row', 'Order ID', 'Order Type', 'Order Status', 'Dealer ID', 'Employee Contribution', 'Employee-Date Contribution',
  'Retailer Visit Contribution', 'Unique Order Retailer Contribution', 'Order Amount Contribution', 'Source Rule',
  'NCOT Source Row', 'NCOT Created At', 'New Dealer ID', 'New Dealer Name', 'Matched Check-In Source Row', 'Matched Check-In Time', 'Match / Exclusion Reason',
]);

const weeklyAuditRow = (kpi, weekKey, actual, row, measures, rule) => ({
  'Record Type': row ? 'SOURCE DETAIL' : 'MANUAL ACTUAL',
  KPI: kpi,
  Week: WEEKLY_SALES_PERFORMANCE_WEEKS.find(({ key }) => key === weekKey)?.label || weekKey,
  'Reported Weekly Actual': actual ?? '',
  'Source Row': row?.sourceRow ?? '',
  Date: row?.dateLabel || row?.dateKey || '',
  'Sales User': row?.salesUserName || '',
  'Employee ID': row?.empId || '',
  'Sales User Designation': row?.designationLabel || row?.designation || '',
  'Joint Working': row?.jointWorkingLabel || row?.jointWorking || '',
  'Joint Working Name': row?.seniorLabel || row?.seniorName || '',
  'Joint Working Designation': row?.jointWorkingDesignationLabel || row?.jointWorkingDesignation || '',
  Type: row?.typeLabel || row?.type || '',
  'Type ID': row?.typeId || '',
  'Designation Sales Type': row?.designationSalesTypeLabel || row?.designationSalesType || '',
  'Secondary Order Count': row?.secondaryOrderCount ?? '',
  'Basic Order Value': row?.basicOrderValue ?? '',
  'Secondary Order Source Row': row?.secondaryOrderSourceRow ?? '',
  'Check-In Source Row': row?.checkInSourceRow ?? '',
  'Order ID': row?.orderId || '',
  'Order Type': row?.orderType || '',
  'Order Status': row?.orderStatus || '',
  'Dealer ID': row?.dealerId || '',
  'Employee Contribution': measures.employee ?? '',
  'Employee-Date Contribution': measures.employeeDate ?? '',
  'Retailer Visit Contribution': measures.retailerVisit ?? '',
  'Unique Order Retailer Contribution': measures.orderRetailer ?? '',
  'Order Amount Contribution': measures.orderAmount ?? '',
  'Source Rule': rule,
  'NCOT Source Row': row?.ncotSourceRow ?? '',
  'NCOT Created At': row?.ncotCreatedAt ?? '',
  'New Dealer ID': row?.dealerId || '',
  'New Dealer Name': row?.dealerName || '',
  'Matched Check-In Source Row': row?.matchedCheckInSourceRow ?? '',
  'Matched Check-In Time': row?.matchedCheckInTime ?? '',
  'Match / Exclusion Reason': row?.matchReason || '',
});

/** Raw Check-In rows and row-level contributions for every calculated weekly actual. */
export function buildWeeklySalesActualAudit(prepared, month, addon, managerKpiResult, manualActuals = {}) {
  if (!addon) return [];
  const sourceRows = prepared.rowsByMonth?.get(month) || [];
  const rows = [];
  const identityOf = (row) => row.empId ? `ID:${normalize(row.empId)}` : (row.salesUserKey ? `NAME:${normalize(row.salesUserKey)}` : '');
  const seenEmployee = new Set();
  const seenJointDayPairs = new Set();
  const eligibleSsp = new Set(Q1_Q3_REPORT_DESIGNATION_RULES.managerTsoTsiTsm.map(normalize));

  for (const row of sourceRows) {
    const week = getWeeklySalesPerformanceBucket(row.dateKey, month);
    const identity = identityOf(row);
    if (!week || row.jointWorking !== 'YES' || !eligibleSsp.has(normalize(row.designation)) || !identity) continue;
    const employeeKey = `${week}|${identity}`;
    rows.push(weeklyAuditRow('TOTAL NO. OF SSP (SENIOR SALES PERSON)', week, addon.actualByRow.ssp[week], row, {
      employee: seenEmployee.has(employeeKey) ? 0 : 1,
    }, 'Unique eligible Manager + Territory employee identity with Joint Working = YES, counted once per week.'));
    seenEmployee.add(employeeKey);
  }

  const q2Rows = managerKpiResult?.details?.q2SourceRowsByBucket || {};
  const sourceByRow = new Map(sourceRows.map((row) => [row.sourceRow, row]));
  for (const week of addon.weeks) {
    for (const source of q2Rows[week.key] || []) {
      const sourceRow = sourceByRow.get(source.sourceRow);
      const identity = source.empId ? `ID:${normalize(source.empId)}` : (sourceRow?.salesUserKey ? `NAME:${normalize(sourceRow.salesUserKey)}` : `NAME:${normalize(source.employee)}`);
      const pairKey = `${week.key}|${identity}|${source.date}`;
      rows.push(weeklyAuditRow('TOTAL DAYS OF JOINT WORKING', week.key, addon.actualByRow.jointDays[week.key], sourceRow || source, {
        employeeDate: seenJointDayPairs.has(pairKey) ? 0 : 1,
      }, 'Unique Manager + Territory employee/date pair among Check-Ins qualifying under the Q.2 retailer rules.'));
      seenJointDayPairs.add(pairKey);
      rows.push(weeklyAuditRow('NO. OF RETAILERS VISITED', week.key, addon.actualByRow.retailersVisited[week.key], sourceRow || source, {
        retailerVisit: 1,
      }, 'Every source row included by Q.2 · Manager + Territory Joint Working KPI.'));
    }
  }

  for (const week of addon.weeks) {
    for (const order of addon.matchedSecondaryOrdersByWeek?.[week.key] || []) {
      const checkIn = order.matchedCheckIn || {};
      const auditRecord = {
        ...checkIn,
        sourceRow: order.sourceRow,
        checkInSourceRow: checkIn.sourceRow,
        secondaryOrderSourceRow: order.sourceRow,
        dateKey: order.dateKey,
        dateLabel: order.dateLabel,
        salesUserName: order.salesUserName || checkIn.salesUserName,
        empId: order.empId || checkIn.empId,
        basicOrderValue: order.basicAmount,
        orderId: order.orderId,
        orderType: order.orderType,
        orderStatus: order.status,
        dealerId: order.dealerId,
      };
      const orderMatchRule = `Same-day Manager/Territory + named Executive/BDO Joint Working = YES in either direction; counter matched by ${order.matchMethod || 'counter identity'}. Unique Order ID counted once.`;
      rows.push(weeklyAuditRow('NO. OF ORDERS RECEIVED FROM THE RETAILER VISITED', week.key, addon.actualByRow.orders[week.key], auditRecord, {
        orderRetailer: 1,
      }, `Unique Visit Order ID from Secondary Order Report; ${orderMatchRule}`));
      rows.push(weeklyAuditRow('TOTAL ORDER AMOUNT', week.key, addon.actualByRow.orderAmount[week.key], auditRecord, {
        orderAmount: order.basicAmount,
      }, `Basic Order Value counted once per qualifying Visit Order; ${orderMatchRule}`));
      rows.push(weeklyAuditRow('AVERAGE ORDER VALUE', week.key, addon.actualByRow.averageOrderValue[week.key], auditRecord, {
        orderRetailer: 1,
        orderAmount: order.basicAmount,
      }, `Calculated as weekly Total Order Amount ÷ ${addon.actualByRow.orders[week.key] ?? 0} qualifying unique Order IDs; Basic Order Value and order count use the same matched Visit Orders.`));
    }
  }

  for (const row of addon.rows.filter(({ key }) => key === 'retainedRetailers' || (key === 'newRetailers' && !addon.ncotActualsLoaded))) {
    for (const week of addon.weeks) {
      const value = manualActuals[row.key]?.[week.key];
      const manualValue = value === '' || value === undefined || value === null ? 'PENDING' : isValidManualActual(value) ? Number(value) : 'INVALID VALUE';
      rows.push(weeklyAuditRow(row.label, week.key, manualValue, null, {},
        'Manual weekly actual entered by the user and saved in this browser; there are no Check-In source rows for this value.'));
    }
  }
  for (const week of addon.weeks) {
    for (const item of addon.newRetailerAuditRowsByWeek?.[week.key] || []) {
      const auditRecord = {
        sourceRow: item.ncotSourceRow, dateKey: item.dateKey, dateLabel: item.dateKey,
        salesUserName: item.employeeName, empId: item.employeeId,
        jointWorking: item.matchedCheckIn ? 'YES' : '', dealerId: item.dealerId, dealerName: item.dealerName,
        ncotSourceRow: item.ncotSourceRow, ncotCreatedAt: item.ncotCreatedAt,
        matchedCheckInSourceRow: item.matchedCheckInSourceRow, matchedCheckInTime: item.matchedCheckInTime,
        matchReason: item.matchReason,
      };
      rows.push(weeklyAuditRow('NEW RETAILER ADDED', week.key, addon.actualByRow.newRetailers[week.key], auditRecord, {
        retailerVisit: item.contribution,
      }, item.matchReason.startsWith('Counted by management-confirmed November 2026 exception')
        ? 'Management-confirmed November 2026 exception for Dealer ID RET-100739 or 76762; counted by NCOT Month and First Order Date.'
        : 'Unique dealer from NCOT Report; creator identity and date match a Check-In with Joint Working = YES, and the dealer creation timestamp is later than that Check-In.'));
    }
  }
  return rows.sort((a, b) => String(a.Week).localeCompare(String(b.Week)) || String(a.KPI).localeCompare(String(b.KPI)) || (Number(a['Source Row']) || 0) - (Number(b['Source Row']) || 0));
}

function parseCheckInTime(value, dateKey) {
  if (value instanceof Date && !Number.isNaN(value.getTime()) && dateKey) {
    const [year, month, day] = dateKey.split('-').map(Number);
    return new Date(year, month - 1, day, value.getHours(), value.getMinutes(), value.getSeconds());
  }
  if (typeof value === 'number' && value >= 0 && value < 1 && dateKey) {
    const [year, month, day] = dateKey.split('-').map(Number);
    const seconds = Math.round(value * 24 * 60 * 60);
    return new Date(year, month - 1, day, Math.floor(seconds / 3600), Math.floor((seconds % 3600) / 60), seconds % 60);
  }
  const raw = String(value ?? '').trim();
  const time = raw.match(/(?:^|[ T])([01]?\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?\s*(AM|PM)?/i);
  if (!time || !dateKey) return null;
  const [year, month, day] = dateKey.split('-').map(Number);
  let hours = Number(time[1]);
  if (time[4]?.toUpperCase() === 'PM' && hours < 12) hours += 12;
  if (time[4]?.toUpperCase() === 'AM' && hours === 12) hours = 0;
  return new Date(year, month - 1, day, hours, Number(time[2]), Number(time[3] || 0));
}

function calculateNewRetailerActuals(prepared, month, ncotReport) {
  const weeks = Object.fromEntries(WEEKLY_SALES_PERFORMANCE_WEEKS.map(({ key }) => [key, 0]));
  const audit = Object.fromEntries(WEEKLY_SALES_PERFORMANCE_WEEKS.map(({ key }) => [key, []]));
  if (!Array.isArray(ncotReport?.records)) return { loaded: false, weeks, audit, statuses: {} };
  const hasCheckInMonth = Boolean(prepared.rowsByMonth?.has(month));
  const checkInsByEmployeeDate = new Map();
  for (const row of prepared.rowsByMonth?.get(month) || []) {
    if (row.jointWorking !== 'YES' || !row.dateKey) continue;
    const identity = row.empId ? `ID:${normalize(row.empId)}` : row.salesUserKey ? `NAME:${normalize(row.salesUserKey)}` : '';
    const checkInAt = parseCheckInTime(row.checkInRaw, row.dateKey);
    if (!identity || !checkInAt) continue;
    const key = `${identity}|${row.dateKey}`;
    const matches = checkInsByEmployeeDate.get(key) || [];
    matches.push({ row, checkInAt });
    checkInsByEmployeeDate.set(key, matches);
  }
  const countedDealers = new Set();
  const statuses = {};
  // Management confirmed these two November NCOT records as valid additions,
  // even though the export does not prove the normal same-day/time criteria.
  const novemberConfirmedDealerIds = new Set(['RET-100739', '76762']);
  for (const record of ncotReport.records) {
    const confirmedNovemberDealer = month === '2026-11'
      && record.reportMonthKey === '2026-11'
      && novemberConfirmedDealerIds.has(String(record.dealerId || '').trim());
    const bucket = getWeeklySalesPerformanceBucket(
      confirmedNovemberDealer ? record.firstOrderDateKey : record.dateKey,
      month,
    );
    if (!bucket) continue;
    const identity = record.employeeId ? `ID:${normalize(record.employeeId)}` : record.employeeName ? `NAME:${normalize(record.employeeName)}` : '';
    const possibleMatches = identity ? checkInsByEmployeeDate.get(`${identity}|${record.dateKey}`) || [] : [];
    const matched = record.createdAt ? possibleMatches.filter(({ checkInAt }) => record.createdAt > checkInAt).sort((a, b) => b.checkInAt - a.checkInAt)[0] : null;
    const dealerKey = record.dealerKey ? `${bucket}|${record.dealerKey}` : '';
    const duplicate = Boolean((matched || confirmedNovemberDealer) && countedDealers.has(dealerKey));
    const contribution = (matched || confirmedNovemberDealer) && dealerKey && !duplicate ? 1 : 0;
    if (contribution) { countedDealers.add(dealerKey); weeks[bucket] += 1; }
    const matchReason = contribution && confirmedNovemberDealer ? 'Counted by management-confirmed November 2026 exception for this Dealer ID; assigned to week by First Order Date.'
      : contribution ? 'Counted: created after a same-day Joint Working = YES Check-In.'
      : duplicate ? 'Duplicate dealer ID/name in this weekly bucket; counted once.'
        : !record.createdAt ? 'Excluded: NCOT creation time is missing or invalid; date-only rows cannot prove creation was after Check-In.'
          : !identity ? 'Excluded: NCOT creator employee ID/name is missing.'
            : !record.dealerKey ? 'Excluded: dealer ID/name is missing.'
              : !possibleMatches.length ? 'Excluded: no same-employee, same-day Joint Working = YES Check-In with a valid Check-In time.'
                : 'Excluded: dealer creation was not later than the matching Check-In.';
    audit[bucket].push({ ncotSourceRow: record.sourceRow, ncotCreatedAt: record.createdAtLabel, dateKey: confirmedNovemberDealer ? record.firstOrderDateKey : record.dateKey, employeeId: record.employeeId, employeeName: record.employeeName, dealerId: record.dealerId, dealerName: record.dealerName, matchedCheckIn: Boolean(matched), matchedCheckInSourceRow: matched?.row.sourceRow ?? '', matchedCheckInTime: matched?.row.checkInRaw ?? '', contribution, matchReason });
  }
  for (const week of WEEKLY_SALES_PERFORMANCE_WEEKS) statuses[week.key] = hasCheckInMonth ? 'No qualifying NCOT dealer created after a same-day Joint Working = YES Check-In' : 'UPLOAD CHECK-IN REPORT';
  return { loaded: true, weeks: hasCheckInMonth ? weeks : Object.fromEntries(WEEKLY_SALES_PERFORMANCE_WEEKS.map(({ key }) => [key, null])), audit, statuses };
}

export function calculateWeeklySalesPerformanceAddon(prepared, month, q1Q3Result, secondaryOrders = null, managerKpiResult = null, ncotReport = null, masterDealers = []) {
  const ssp = newWeekSets();
  const jointDays = newWeekSets();
  const ordersByWeek = newWeekSets();
  const basicAmountByWeek = Object.fromEntries(WEEKLY_SALES_PERFORMANCE_WEEKS.map(({ key }) => [key, 0]));
  const missingOrderAmountsByWeek = newWeekSets();
  const matchedSecondaryOrdersByWeek = Object.fromEntries(WEEKLY_SALES_PERFORMANCE_WEEKS.map(({ key }) => [key, []]));
  const q2SourceRowsByBucket = managerKpiResult?.details?.q2SourceRowsByBucket || {};
  for (const week of WEEKLY_SALES_PERFORMANCE_WEEKS) {
    const seenPairs = new Set();
    for (const source of q2SourceRowsByBucket[week.key] || []) {
      const identity = source.empId ? `ID:${normalize(source.empId)}` : `NAME:${normalize(source.employee)}`;
      if (!identity.replace('NAME:', '') || !source.date) continue;
      seenPairs.add(`${identity}|${source.date}`);
    }
    jointDays[week.key] = seenPairs;
  }
  for (const row of prepared.rowsByMonth?.get(month) || []) {
    const bucket = getWeeklySalesPerformanceBucket(row.dateKey, month);
    if (!bucket || row.jointWorking !== 'YES' || !allowedSenior.has(normalize(row.designation))) continue;
    const identity = row.empId ? `ID:${normalize(row.empId)}` : (row.salesUserKey ? `NAME:${normalize(row.salesUserKey)}` : '');
    if (identity) {
      ssp[bucket].add(identity);
    }
  }
  const eligibleCheckInsByDate = new Map();
  const dealerMasterById = new Map(masterDealers.map((dealer) => [dealerCodeKey(dealer.accountCode), dealer]).filter(([id]) => id));
  for (const row of prepared.rowsByMonth?.get(month) || []) {
    if (!isWeeklyOrderJointWorkingEligible(row)) continue;
    if (!row.dateKey) continue;
    const matches = eligibleCheckInsByDate.get(row.dateKey) || [];
    matches.push(row);
    eligibleCheckInsByDate.set(row.dateKey, matches);
  }
  const seenOrderIds = new Set();
  for (const order of secondaryOrders?.records || []) {
    if (!isAcceptedVisitOrder(order) || !order.orderId || !order.dateKey) continue;
    const bucket = getWeeklySalesPerformanceBucket(order.dateKey, month);
    if (!bucket) continue;
    if (seenOrderIds.has(normalize(order.orderId))) continue;
    // Joint Working can be recorded under the SSP while the salesperson punches the order.
    // The business match is the same calendar date and the same counter, not the order creator.
    const candidates = eligibleCheckInsByDate.get(order.dateKey) || [];
    const match = matchOrderToCheckIn(order, candidates, dealerMasterById);
    if (!match) continue;
    seenOrderIds.add(normalize(order.orderId));
    ordersByWeek[bucket].add(normalize(order.orderId));
    if (order.basicAmount === null || order.basicAmount === undefined || !Number.isFinite(Number(order.basicAmount))) missingOrderAmountsByWeek[bucket].add(normalize(order.orderId));
    else basicAmountByWeek[bucket] += Number(order.basicAmount);
    matchedSecondaryOrdersByWeek[bucket].push({ ...order, matchMethod: match.method, matchedCheckIn: match.checkIn });
  }
  const hasSecondaryOrderReport = Array.isArray(secondaryOrders?.records);
  const orderAmount = Object.fromEntries(WEEKLY_SALES_PERFORMANCE_WEEKS.map(({ key }) => [key,
    !hasSecondaryOrderReport ? null : missingOrderAmountsByWeek[key].size ? null : roundUpToWhole(basicAmountByWeek[key]),
  ]));
  const newRetailers = calculateNewRetailerActuals(prepared, month, ncotReport);
  const actualByRow = {
    ssp: Object.fromEntries(Object.keys(ssp).map((key) => [key, ssp[key].size])),
    jointDays: Object.fromEntries(Object.keys(jointDays).map((key) => [key, jointDays[key].size])),
    retailersVisited: Object.fromEntries(WEEKLY_SALES_PERFORMANCE_WEEKS.map(({ key }) => [key, managerKpiResult?.values?.q2?.[key] ?? (prepared.rowsByMonth?.has(month) ? 0 : null)])),
    orders: Object.fromEntries(WEEKLY_SALES_PERFORMANCE_WEEKS.map(({ key }) => [key, hasSecondaryOrderReport ? ordersByWeek[key].size : null])),
    orderAmount,
    averageOrderValue: Object.fromEntries(WEEKLY_SALES_PERFORMANCE_WEEKS.map(({ key }) => [key, !hasSecondaryOrderReport || orderAmount[key] === null || ordersByWeek[key].size === 0 ? null : roundUpToWhole(basicAmountByWeek[key] / ordersByWeek[key].size)])),
    retainedRetailers: Object.fromEntries(WEEKLY_SALES_PERFORMANCE_WEEKS.map(({ key }) => [key, null])),
    newRetailers: newRetailers.weeks,
  };
  return { month, weeks: WEEKLY_SALES_PERFORMANCE_WEEKS, rows: WEEKLY_SALES_PERFORMANCE_ROWS, actualByRow, q2SourceRowsByBucket, matchedSecondaryOrdersByWeek, ncotActualsLoaded: newRetailers.loaded, newRetailerAuditRowsByWeek: newRetailers.audit,
    statuses: {
      orders: Object.fromEntries(WEEKLY_SALES_PERFORMANCE_WEEKS.map(({ key }) => [key, hasSecondaryOrderReport ? 'No qualifying matched Visit Orders' : 'UPLOAD SECONDARY ORDER REPORT'])),
      orderAmount: Object.fromEntries(WEEKLY_SALES_PERFORMANCE_WEEKS.map(({ key }) => [key, !hasSecondaryOrderReport ? 'UPLOAD SECONDARY ORDER REPORT' : missingOrderAmountsByWeek[key].size ? 'MISSING BASIC ORDER VALUE' : 'No qualifying matched Visit Orders'])),
      averageOrderValue: Object.fromEntries(WEEKLY_SALES_PERFORMANCE_WEEKS.map(({ key }) => [key, !hasSecondaryOrderReport ? 'UPLOAD SECONDARY ORDER REPORT' : missingOrderAmountsByWeek[key].size ? 'MISSING BASIC ORDER VALUE' : 'PENDING'])),
      newRetailers: newRetailers.statuses,
    },
  };
}

export function readManualActuals(storage) {
  try {
    const target = storage ?? globalThis.localStorage;
    if (!target) return {};
    const parsed = JSON.parse(target.getItem(WEEKLY_SALES_PERFORMANCE_STORAGE_KEY) || '{}');
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

export function readWeeklySalesPlanOverrides(storage) {
  try {
    const target = storage ?? globalThis.localStorage;
    if (!target) return {};
    const parsed = JSON.parse(target.getItem(WEEKLY_SALES_PLAN_STORAGE_KEY) || '{}');
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

export function isValidPlanValue(value) {
  return value !== '' && value !== null && value !== undefined && Number.isFinite(Number(value)) && Number(value) >= 0;
}

export function isValidManualActual(value) {
  if (value === '' || value === null || value === undefined) return true;
  const number = Number(value);
  return Number.isFinite(number) && number >= 0;
}

export function displayManualActual(value) {
  if (value === '' || value === null || value === undefined) return 'Pending';
  if (!isValidManualActual(value)) return 'INVALID VALUE';
  return Number(value);
}

export function getWeeklySalesMonthTotal(addon, row, manualActualsForMonth = {}, monthHasData = true) {
  if (!addon || !row) return 'PENDING';
  if (row.key === 'newRetailers' && addon.ncotActualsLoaded && !monthHasData) return 'UPLOAD CHECK-IN REPORT';
  const manual = row.key === 'retainedRetailers' || (row.key === 'newRetailers' && !addon.ncotActualsLoaded);
  if (manual) {
    const values = addon.weeks.map((week) => manualActualsForMonth[row.key]?.[week.key]);
    if (values.some((value) => value !== '' && value !== null && value !== undefined && !isValidManualActual(value))) return 'INVALID VALUE';
    if (values.some((value) => value === '' || value === null || value === undefined)) return 'PENDING';
    return values.reduce((sum, value) => sum + Number(value), 0);
  }
  if (!monthHasData) return 'PENDING';
  if (row.key === 'averageOrderValue') {
    const orderCount = addon.weeks.reduce((sum, week) => sum + (addon.actualByRow.orders[week.key] ?? 0), 0);
    const amounts = addon.weeks.map((week) => addon.actualByRow.orderAmount[week.key]);
    const missingAmount = amounts.findIndex((value) => value === null || value === undefined);
    if (missingAmount >= 0) return addon.statuses.orderAmount[addon.weeks[missingAmount].key] || 'PENDING';
    if (!orderCount) return 'PENDING';
    return roundUpToWhole(amounts.reduce((sum, value) => sum + Number(value), 0) / orderCount);
  }
  const values = addon.weeks.map((week) => addon.actualByRow[row.key]?.[week.key]);
  const missingIndex = values.findIndex((value) => value === null || value === undefined);
  if (missingIndex >= 0) return addon.statuses[row.key]?.[addon.weeks[missingIndex].key] || 'PENDING';
  return values.reduce((sum, value) => sum + Number(value), 0);
}

export function buildWeeklySalesPerformanceExportRows(addon, manualActualsForMonth = {}, planOverridesForMonth = {}, monthHasData = true) {
  if (!addon) return [];
  const actualFor = (row, weekKey) => {
    if (row.key === 'retainedRetailers' || (row.key === 'newRetailers' && !addon.ncotActualsLoaded)) return displayManualActual(manualActualsForMonth[row.key]?.[weekKey]);
    if (row.key === 'newRetailers') return addon.actualByRow.newRetailers[weekKey] ?? addon.statuses.newRetailers?.[weekKey] ?? 'PENDING';
    if (row.key === 'orders' || row.key === 'orderAmount') return addon.actualByRow[row.key][weekKey] ?? addon.statuses[row.key][weekKey];
    if (row.key === 'averageOrderValue') return addon.actualByRow.averageOrderValue[weekKey] ?? addon.statuses.averageOrderValue?.[weekKey] ?? 'PENDING';
    return addon.actualByRow[row.key][weekKey];
  };
  return [
    ['KPI', ...addon.weeks.flatMap((week) => [`${week.label} PLAN`, `${week.label} ACTUAL`]), 'MONTH TOTAL ACTUAL'],
    ...addon.rows.map((row) => [row.label, ...addon.weeks.flatMap((week) => [Number(planOverridesForMonth[row.key]?.[week.key] ?? row.plan), actualFor(row, week.key)]), getWeeklySalesMonthTotal(addon, row, manualActualsForMonth, monthHasData)]),
  ];
}
