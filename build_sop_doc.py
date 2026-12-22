from docx import Document
from docx.shared import Inches, Pt, RGBColor
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.enum.table import WD_TABLE_ALIGNMENT, WD_CELL_VERTICAL_ALIGNMENT
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.enum.section import WD_SECTION
from pathlib import Path

out = Path(__file__).resolve().parent / 'docs' / 'Check-In_Route_Analytics_Dashboard_SOP.docx'
doc = Document()
sec = doc.sections[0]
sec.top_margin = Inches(.68); sec.bottom_margin = Inches(.65); sec.left_margin = Inches(.78); sec.right_margin = Inches(.78)
sec.header_distance = Inches(.3); sec.footer_distance = Inches(.35)
styles = doc.styles
title_ppr=styles['Title']._element.get_or_add_pPr()
title_border=title_ppr.find(qn('w:pBdr'))
if title_border is not None: title_ppr.remove(title_border)
styles['Normal'].font.name='Aptos'; styles['Normal'].font.size=Pt(9.5); styles['Normal'].font.color.rgb=RGBColor(40,52,69)
styles['Normal'].paragraph_format.space_after=Pt(5); styles['Normal'].paragraph_format.line_spacing=1.08
for name,size,color in [('Title',28,'14345A'),('Heading 1',18,'14345A'),('Heading 2',13,'176B87'),('Heading 3',10.5,'176B87')]:
    s=styles[name]; s.font.name='Aptos Display' if name!='Heading 3' else 'Aptos'; s.font.size=Pt(size); s.font.bold=True; s.font.color.rgb=RGBColor.from_string(color)
    s.paragraph_format.space_before=Pt(10 if name!='Title' else 0); s.paragraph_format.space_after=Pt(5)

# Header/footer
header=sec.header.paragraphs[0]; header.text='CHECK-IN ROUTE ANALYTICS  |  OPERATING PROCEDURE'; header.style='Caption'; header.runs[0].font.color.rgb=RGBColor(90,112,136); header.runs[0].font.bold=True
footer=sec.footer.paragraphs[0]; footer.alignment=WD_ALIGN_PARAGRAPH.CENTER
r=footer.add_run('Internal working guide  •  Current application rules  •  Page '); r.font.size=Pt(8); r.font.color.rgb=RGBColor(100,116,139)
fld=OxmlElement('w:fldSimple'); fld.set(qn('w:instr'),'PAGE'); footer._p.append(fld)

def shade(cell, fill):
    tcPr=cell._tc.get_or_add_tcPr(); shd=OxmlElement('w:shd'); shd.set(qn('w:fill'),fill); tcPr.append(shd)
def set_cell_text(cell,text,bold=False,color='26384A',size=8.3):
    cell.text=''; p=cell.paragraphs[0]; p.paragraph_format.space_after=Pt(0); p.paragraph_format.space_before=Pt(0)
    rr=p.add_run(str(text)); rr.bold=bold; rr.font.name='Aptos'; rr.font.size=Pt(size); rr.font.color.rgb=RGBColor.from_string(color)
    cell.vertical_alignment=WD_CELL_VERTICAL_ALIGNMENT.CENTER

def table(headers, rows, widths=None):
    t=doc.add_table(rows=1, cols=len(headers)); t.alignment=WD_TABLE_ALIGNMENT.CENTER; t.autofit=False
    t.style='Table Grid'
    if widths:
        scale=6.25/sum(widths)
        widths=[w*scale for w in widths]
        tbl_pr=t._tbl.tblPr
        tbl_w=tbl_pr.find(qn('w:tblW'))
        if tbl_w is None:
            tbl_w=OxmlElement('w:tblW')
            tbl_pr.append(tbl_w)
        tbl_w.set(qn('w:w'),str(int(sum(widths)*1440)))
        tbl_w.set(qn('w:type'),'dxa')
        for col,w in zip(t.columns,widths): col.width=Inches(w)
    for i,h in enumerate(headers): set_cell_text(t.rows[0].cells[i],h,True,'FFFFFF',8); shade(t.rows[0].cells[i],'176B87')
    for n,row in enumerate(rows):
        cells=t.add_row().cells
        if widths:
            for c,w in zip(cells,widths): c.width=Inches(w)
        for i,val in enumerate(row):
            set_cell_text(cells[i],val,size=8)
            if n%2==1: shade(cells[i],'F1F6FA')
    header_props=t.rows[0]._tr.get_or_add_trPr()
    repeat_header=OxmlElement('w:tblHeader'); repeat_header.set(qn('w:val'),'true'); header_props.append(repeat_header)
    for row in t.rows:
        row_props=row._tr.get_or_add_trPr()
        row_props.append(OxmlElement('w:cantSplit'))
    doc.add_paragraph().paragraph_format.space_after=Pt(1)
    return t

def para(text='',boldlead=None):
    p=doc.add_paragraph()
    if boldlead and text.startswith(boldlead):
        p.add_run(boldlead).bold=True; p.add_run(text[len(boldlead):])
    else: p.add_run(text)
    return p

def bullets(items):
    for x in items:
        p=doc.add_paragraph(style='List Bullet'); p.paragraph_format.space_after=Pt(2); p.add_run(x)
def numbered(items):
    for x in items:
        p=doc.add_paragraph(style='List Number'); p.paragraph_format.space_after=Pt(3); p.add_run(x)

# Title page in compact form
p=doc.add_paragraph(style='Title'); p.add_run('Check In Route Analytics Dashboard SOP')
p=doc.add_paragraph(); p.paragraph_format.space_after=Pt(12); rr=p.add_run('Dashboard inventory, data sources, business rules, and operating steps'); rr.font.size=Pt(12); rr.font.color.rgb=RGBColor(23,107,135)
table(['Document control','Details'],[
('Version / reviewed','4.3 · 22 December 2026'),('Application','Check-In Route Analytics · browser-based CRM analytics'),('Purpose','Explain what each dashboard reports, how it calculates values, what source fields it uses, and how to operate and reconcile it.'),('Rule authority','Current application source code plus user-approved business clarifications recorded during implementation. Where rules differ by report, the report-specific rule is stated separately.')],[1.55,5.9])
para('Read this SOP as a guide to the current app. Calculated values come from the workbook loaded in that browser; manual plans and selected manual actuals are separate inputs. The same word, such as “Q1” or “unique,” can mean different things in separate dashboards, so use the report name and scope shown in each section.')
para('The current light theme follows the official CRM reference: a deep navy vertical navigation rail, compact white content cards, royal-blue active navigation and primary actions, with green reserved for secondary-sales accents. Use Appearance to switch Light, Dark, or System mode; the selection is retained in this browser.')

doc.add_heading('1. What the application contains',level=1)
para('The app is one browser-based application with shared uploads and separate report tabs. It does not combine the business rules of the Manager-only KPI, the Manager + Territory copy, the Q1–Q3 reports, and the weekly sales table.')
table(['Tab / section','What it shows','Primary inputs'],[
('Dashboard','Check-in records, employee/date filters, route on map, actual versus suggested visit sequence, route metrics.','Check-In workbook; Attendance and Dealer Master are optional enrichments.'),
('Tour Plan','Daily or monthly planned dealer visits, route map, approvals/locks, and plan-versus-actual matching.','Dealer Master required; Attendance and Check-In add route context.'),
('Check-in Analysis','Repeated employee/date/location/type groups, breakdowns, filters, and verification export.','Check-In workbook.'),
('Joint Working KPI','Original Manager-only Q1/Q2/Q3 table, plus the separate Manager + Territory version.','Check-In workbook.'),
('Joint Working Report','Date-wise Joint Working = YES visit details with Attendance times and BDO/date summary; Excel download.','Currently loaded Check-In workbook; Attendance Report for Start/Stop.'),
('Q1–Q2 Reports','Dedicated Manager + Territory Q1 visit-day report and Q2 unique Channel Partner report.','Check-In workbook.'),
('Weekly Sales Performance','Weekly plan versus actual rows, editable plans, manual retailer actuals, and Secondary Order Report upload for Q.4/Q.5.','Check-In workbook + Secondary Order Report.'),
('CHECKIN-OUT REPORT','Employee-day attendance and visit-category summary with filters and exports.','Check-In workbook + optional Secondary Order Report.'),
('Comp-Off Records','Employee-wise Sunday and National Holiday ledger, rule decisions, persistent Pending/Availed/Expired status, and export/print.','Check-In workbook + optional Attendance Report; National Holiday dates.'),
('Location Master','Indian PIN directory dashboard, source-office records, exact-PIN lookup, search, safe import, and exports.','Bundled All-India-Pincode-Directory source CSV; optional user location imports.'),
('Employee Tour Plan','Historical employee/day route, attendance anchors, expected distance, and detailed route audit.','Check-In and Attendance; Dealer Master can enrich GPS.')],[1.55,3.15,2.75])

doc.add_heading('2. Standard operating procedure',level=1)
bullets([
    'Open the deployed application. A new browser tab shows the branded welcome image. Click Login to enter the dashboard; the welcome screen remains dismissed on refresh in that same tab and appears again when a new tab is opened after closing it. This is a start screen, not a credential check.',
    'Use the Download Dashboard SOP link in the page footer to retrieve the current published procedure.',
'Upload the current Check-In / Check-Out workbook. The app parses it in the browser for the current page session only; refreshing or closing the page clears uploaded report data, so upload the workbook again when you return.',
'Upload the matching Attendance Report for attendance start/stop times, coordinates, and route anchors. Upload Dealer Master for assigned dealers, planning, and optional visit-coordinate matching.',
'Upload the Secondary Order Report from the Weekly Sales Performance tab. Q.4/Q.5 stay pending until both the Check-In workbook and Secondary Order Report are available.',
'CHECKIN-OUT REPORT reuses the same Check-In upload. The Secondary Order Report is also used there for order count and sale when its matching rules are met.',
'Open Comp-Off Records to generate an employee-wise Sunday/National Holiday ledger from the loaded Check-In and Attendance reports. Add a holiday date manually or upload an Excel/CSV Holiday Report; national dates are saved in this browser.',
'Open 📍 LOCATION MASTER once to load the bundled Indian PIN directory. Use its Dashboard, Location Records, or Import Data tabs. After it loads, the Dashboard provides geographic filters and exact PIN directory enrichment where the Check-In workbook supplies a PIN code.',
'Choose the dashboard tab and reporting month. Confirm the source file name and month before interpreting or exporting values.',
'Use Calculation Details or source audit tables to inspect source rows, eligibility, duplicates, missing identifiers, and exclusion reasons when a KPI does not reconcile.',
'In Weekly Sales Performance, the Month Total column appears after Week 4. Use each KPI report or the Actuals Detail exports to download all four weekly actuals, the month total, and (for calculated KPIs) the source rows and contribution values behind those actuals.',
'Export the report after confirming its scope. CSV/Excel exports follow the report calculations; they do not change them.'
])
doc.add_heading('3. Welcome screen and tab behavior',level=1)
para('Each new browser tab starts on a branded welcome screen using the Check-In Route Analytics artwork, fitted in full without cropping. A prominent blue Login button sits above the screen midpoint. Login opens the dashboard and records dismissal in that tab’s sessionStorage. Refreshing the same tab keeps the dashboard open; closing the tab ends that session, so a newly opened tab shows the welcome screen again. The Login button is a navigation/start control and does not verify credentials.')
doc.add_heading('4. Uploaded data and saved settings',level=1)
para('Uploaded Check-In, Attendance, Dealer Master, Secondary Order Report, and NCOT files are session-only and are not retained after a page refresh or close. A Holiday Report is processed in the browser and discarded after its National dates are extracted; those configured dates remain saved in local storage. The app also clears any older persisted Check-In workbook from its previous storage version. Weekly plans, old/new retailer manual actuals, Comp-Off ledger/statuses, custom National Holiday dates, and appearance remain saved in local browser storage.')

doc.add_heading('5. Common data preparation and date handling',level=1)
bullets([
'Workbook values are parsed in the browser. The Check-In parser uses a CheckIn Report worksheet when it can find one; otherwise it uses the first worksheet. Header matching tolerates common header variations and case/punctuation differences.',
'Date parsing accepts Excel date serials, Date objects, day-first numeric dates such as 01-10-2026, and ISO dates. A report row is assigned to the month from its parsed date. Q1–Q3 reporting uses the source Date field; blank or invalid dates are audited and excluded from monthly buckets.',
'Employee identity for deduplication uses Emp ID when present; otherwise a normalized employee name (trimmed, repeated spaces collapsed, case-insensitive) is used. If both are blank, the record cannot contribute to an identity-based count.',
'Designations are normalized for whitespace and capitalization. Where a rule says comma-separated designations, tokens are parsed individually and matched as exact values, rather than substring matches.',
'Zonal Manager exclusions apply only to the reports whose rule explicitly names them. The Weekly Sales Performance table does not inherit Q1–Q3 Zonal Manager exclusions.'
])

doc.add_heading('6. Calendar buckets by report',level=1)
table(['Report','Weekly buckets','Half-month / extra bucket behavior'],[
('Joint Working KPI and Q1–Q3 family','W1 1–7 · W2 8–15 · W3 16–23 · W4 24–last day','1–15TH = W1 + W2. Second half = W3 + W4. Month length uses the selected calendar month.'),
('Weekly Sales Performance','W1 1–7 · W2 8–15 · W3 16–23 · W4 24–last day','No half-month totals in the weekly table.'),
],[1.8,2.7,2.95])
para('These current rules supersede older notes/screenshots that showed 8–14, 16–22, or 23–month-end. Do not mix those historical bucket labels into the current reports.')

doc.add_heading('7. Joint Working KPI tab',level=1)
para('The tab presents two separate tables: the original Manager-only dashboard and a copied Manager + Territory dashboard. The second is an additional scope; it must not change or replace the first dashboard’s results.')
doc.add_heading('7.1 Original Manager-only KPI',level=2)
para('The original table uses the Manager-only approved Sales User designation list. Territory Sales Officer (TSO), Territory Sales Incharge (TSI), and Territory Sales Manager (TSM) are not added to that existing KPI. The employee/partner designation checks, exclusions, bucket definitions, and calculations are kept within this original calculation configuration.')
table(['Metric','Current calculation'],[
('Q1 · Joint Working visit days','Joint Working = YES, nonblank Joint Working Name, approved Manager Sales User designation, and an approved Joint Working Designation. Count unique Manager Emp ID + date within each bucket; if no Emp ID, use normalized employee name. Manager subtotals are summed. The current implementation requires every comma-separated Manager and partner designation token to be in the relevant approved set.'),
('Q2 · Retailers visited with senior','For the original Manager-only table: Joint Working = YES, nonblank Joint Working Name, all Sales User designation tokens approved for Manager, all Joint Working Designation tokens approved for Executive/BDO, and Type DEALER, OTHER/OTHERS, or ENQUIRY. Count each qualifying source row; repeated rows are not deduplicated.'),
('Q3 · Unique distributor visits','Approved Q3 Senior Sales User designation and Type CHANNEL PARTNER. Count a distributor identifier once per bucket using Code → Dealer Channel Partner → Company Name priority and normalized identifier matching. Unique set is shared across senior employees within a bucket.')],[1.85,5.6])
para('The original Manager-only designation lists live in the KPI configuration. Executive/BDO partner values include Executive-Sales variants, Business Development Officer variants, and Senior Executive-Sales variants. See Appendix A for the full configured lists.')
doc.add_heading('7.2 Manager + Territory copy',level=2)
para('This copy adds the configured Territory Sales designation set to eligible Sales Users. It is intentionally a separate calculation option (`includeTerritory`); results from this copy are not written back into the original Manager-only table. Q1 uses the qualifying Q2 source rows and counts unique employee identity + date pairs per week, matching Weekly Sales Performance. Q3 keeps its listed rule. Q2 requires Joint Working = YES, a named partner, an approved Manager or Territory Sales User designation, at least one approved Executive/BDO token in the comma-separated Joint Working Designation, and Type DEALER, OTHER/OTHERS, or ENQUIRY. Every qualifying Check-In row counts once; mixed designations such as “AGM-SALES, EXECUTIVE-SALES” qualify through the approved Executive token. This differs from the original Manager-only Q2, which requires all partner designation tokens to be approved.')

doc.add_heading('8. Q1–Q2 Reports tab',level=1)
para('This report family has its own configuration, separate from the Manager-only KPI. The tab contains the dedicated Manager + Territory Q1 visit-day report and Q2 unique Channel Partner report. The original Manager-only Joint Working KPI remains on its own tab; its additional Manager-only table and the separate Q2 reference-pivot validation are not shown in this report view.')
doc.add_heading('8.1 Q1 · Total days of joint working',level=2)
bullets([
'Q1 uses the same qualifying Manager + Territory Q.2 Check-In source as Weekly Sales Performance: approved Manager or Territory Sales User designation, Joint Working = YES, nonblank Joint Working Name, at least one approved Executive/BDO token in Joint Working Designation, and Type DEALER, OTHER/OTHERS, or ENQUIRY. Zonal Managers SHOBHIT GOEL, OTHERS, ARCHIT GARG, and SHANTANU ATTARY remain excluded by the shared Manager + Territory Q.2 rule.',
'Within each weekly bucket, count each employee identity + date pair once. Prefer Emp ID; when it is blank, use the normalized Sales User Name. Repeated qualifying Q.2 rows for the same identity and date are duplicates and do not increase Q1.',
'The weekly source rows, unique pairs, qualifying row counts, duplicate rows removed, and employee/date details are available from the report audits and downloads. Q1 week values reconcile exactly to Weekly Sales Performance “Total Days of Joint Working.”',
'This Q1 scope belongs to the dedicated Manager + Territory Q1–Q2 Reports tab and the Manager + Territory copy of the Joint Working KPI Dashboard. The original Manager-only KPI table retains its separate rule.'
])
para('The October 2026 comparison references (61, 81, 58, 0; total 200) are validation references only. They are not hardcoded actuals. The dashboard actual must be supported by the loaded source records and its audit.')
doc.add_heading('8.2 Q2 · Unique Channel Partners',level=2)
bullets([
'Uses the configured Q3 Senior designation list (Appendix A5), Type CHANNEL PARTNER, and a usable distributor identifier. Joint Working = YES is not required.',
'Applies the configured Zonal Manager exclusions. The same normalized distributor identifier is counted once globally across eligible Managers within each week (not once per Manager). A distributor may be counted again in a different week.',
'Identifier priority: Dealer Channel Partner Code, then Dealer Channel Partner, then Company Name. Repeated source rows map to one weekly distributor. Audit data shows identifier source and contributing source rows.'
])
doc.add_heading('9. Weekly Sales Performance',level=1)
para('The Source Reconciliation panel places the week selector beside the heading, the ZM table on its own full-width row, and the CSV download below. On narrow screens the controls stack and the table scrolls horizontally. This layout does not change reconciliation calculations.')
para('This is a plan-versus-actual table with eight KPIs, four weekly buckets, and a Month Total column at the end. Plans are editable per week for the selected month; the month picker includes the following 12 months even when no Check-In rows exist yet. Each month’s plan overrides are saved separately in this browser, so saving next month does not replace a prior month. For a future month without source rows, calculated actuals remain Pending. Most actual values are calculated from Check-In; Old Retailer Retained remains manual. New Retailer Added is calculated from the NCOT Report when uploaded and otherwise uses the saved manual actual.')
table(['KPI row','Plan / actual source and calculation'],[
('Total No. of SSP','Plan is editable. Actual is distinct eligible Manager + Territory employee identities per week with Joint Working = YES. Emp ID is preferred; normalized Sales User Name is fallback. This count has no Q1–Q3 Zonal Manager exclusion.'),
('Total Days of Joint Working','Plan is editable. Actual counts unique eligible employee identity + date pairs represented by qualifying Q.2 Check-Ins per week. Displayed row note: Unique Manager + Territory employee/date pairs · Joint Working = YES, SECONDARY WITH BDO +SECONDARY WITH CP + SECONDARY WITH SENIOR = PLAN.'),
('No. of Retailers Visited','Actual is sourced from the Manager + Territory Q2 result. It counts Joint Working = YES rows with a named partner, at least one approved Executive/BDO token in Joint Working Designation, an eligible Manager or Territory Sales User designation, and Type DEALER, OTHER/OTHERS, or ENQUIRY. Each qualifying Check-In row counts once.'),
('No. of Orders Received from the Retailer Visited','Actual counts unique Order IDs from the uploaded Secondary Order Report by order creation date and week. An order qualifies when Order Type is VISIT ORDER, Status is APPROVED or PENDING, and a same-date Check-In has Joint Working = YES, one approved Manager/Territory designation and one approved Executive/BDO designation across the employee and named joint partner, in either direction. The counter matches by Dealer ID and Dealer Type ID. Executive + BDO, Executive + Executive and BDO + BDO working are excluded. For an inquiry converted to a dealer, the IDs may differ. Match the same date, normalized counter name, full mobile number and puncher identity. The puncher can be the Check-In employee or named joint partner. Direct Dealer ID matches allow a different order creator. Duplicate Order IDs count once.'),
('Total Order Amount','Actual sums Basic Order Value from the same unique matched Visit Orders, by the selected week. Orders with other types/statuses or without a same-day eligible Check-In do not contribute. The displayed amount rounds upward to the next whole rupee; if a qualifying order is missing its Basic Order Value, the weekly amount stays pending for review.'),
('Average Order Value','Calculated as weekly Total Order Amount divided by the unique matched Order ID count above, then rounded upward to a whole rupee. It stays pending if there are no qualifying orders or if a qualifying order is missing its Basic Order Value.'),
('Old Retailer Retained','Weekly plan is editable per month; actual is typed manually and saved by month in this browser. Blank actual displays Pending.'),
('New Retailer Added','Upload an NCOT Report to calculate actuals. Normally, a unique dealer counts when its creator identity and date match a Check-In with Joint Working = YES, and the dealer creation timestamp is later than that Check-In. A precise creation time is required; date-only rows do not count. Management-confirmed exception: for November 2026 only, Dealer IDs RET-100739 and 76762 count using the NCOT Month and First Order Date, assigned to the week of that First Order Date. Duplicate dealer IDs/names count once per week. When no NCOT report is loaded, a saved manual actual is used as the fallback.')],[2.4,5.05])
para('The NCOT Report uploader is beside the Secondary Order Report uploader on the Weekly Sales Performance tab. The supplied NCOT workbook uses Dealer Created Date, Employee Code, Assign User, Dealer ID, Company Name, Month, and First Order Date. Employee Code is the preferred creator match; Assign User is the name fallback. Created By is not used as the Check-In identity because it can identify the account that entered the dealer rather than the assigned sales employee. The normal rule matches creator and date to a Joint Working = YES Check-In, then counts the dealer only when its creation timestamp is later than the Check-In time. The supplied workbook contains date only and no creation time, so rows cannot establish that ordering and are excluded under the normal rule. Management specifically confirmed Dealer IDs RET-100739 and 76762 for November 2026; those two are counted by NCOT Month and bucketed by First Order Date despite not meeting the normal creation-time/Check-In match. Their audit rows state this exception. Matched and excluded rows, timestamps, source row references, and contribution values are included in the New Retailer Added actual detail exports. The NCOT upload remains in browser memory and must be uploaded again after refresh or close. Clear the upload to return to manually entered actuals.')
para('The Secondary Order Report uploader is on the Weekly Sales Performance tab. Upload the report for the selected month. A qualifying Visit Order must have Approved or Pending status and match a same-day Check-In for the same counter with Joint Working = YES, one approved Manager/Territory designation and one approved Executive/BDO designation across the employee and named joint partner, in either direction. Executive + BDO, Executive + Executive and BDO + BDO working are excluded. The approved designation lists are the Manager/Territory and Executive/BDO lists documented above. Dealer Check-Ins match by Dealer ID and Type ID. Inquiry Check-Ins may match a converted dealer with a different ID when the same date, normalized counter name, full mobile and puncher identity match. The puncher can be the Check-In employee or named joint partner. For direct Dealer ID matches, the creator and Check-In employee can differ. The inquiry review CSV lists same-day candidate orders with missing or conflicting identity evidence and their source rows. Q.4 counts unique Order IDs and Q.5 sums their Basic Order Value. The ZM reconciliation shows distinct counters, counter-days, order IDs and basic sale separately. Its CSV lists the source rows, Check-In designation, joint partner name and designation, and flags counter-days with multiple orders. Separate order IDs remain in the amount until the source confirms a cancellation or duplicate. Uploads clear on refresh or close.')
para('Individual Question Actual Reports below the weekly table provide a separate CSV and Excel download for each of the eight KPIs. Each report includes the selected month’s four weekly actuals and Month Total; Average Order Value is calculated as the monthly weighted average, while manual retailer totals remain Pending until all four weeks are entered. Calculated KPIs include the qualifying source rows, source file row references, contribution fields, and calculation rule. Q.4, Q.5, and Average Order Value details show the Secondary Order Report Order ID, type, status, Basic Order Value, and matched Check-In row. Manual retailer reports identify the entered values and explain that no Check-In source rows exist. The combined Actuals Detail CSV and Excel exports include weekly summaries plus source detail. Sum each KPI’s contribution column by week to reconcile the actual; duplicate Order IDs and duplicate employee/date pairs contribute only once. Manual retailer counts are labelled as user-entered values and do not have source rows.')
para('Actual amounts are driven by the uploaded Secondary Order Report for the selected month; use the order detail export to confirm the source IDs, status, date, employee match, and Basic Order Value behind each weekly total.')

doc.add_heading('10. Dashboard',level=1)
bullets([
'Filters include date, Sales User, Emp ID, Reporting Manager, Type, and free-text search. Search supports fast matching across the displayed check-in data fields.',
'The visit table and map use the selected/filtered Check-In records. Actual visit order follows recorded Check-In time/source order. Route points require valid coordinates.',
'Attendance start/stop endpoints may anchor the actual route when matching attendance exists. Without attendance anchors the route can be incomplete and may use Check-In points only.',
'The suggested route reorders visit points geographically. It is advisory and does not alter source records. Route comparisons show distance, potential saving, route quality/pattern and direction changes based on available route distances/points.',
'Attendance Google KM is a source value and differs from route distance calculated from GPS. Dealer Master can enrich dealer matches and missing visit GPS when a unique match is available.',
'Exports include filtered or full Check-In rows and related route/report views, depending on the selected export action.'
])

doc.add_heading('11. Tour Plan',level=1)
bullets([
'Dealer Master is required to build assigned-customer plans. The employee/dealer assignment comes from the Dealer Master assignments.',
'Daily route planning selects assigned dealers with valid GPS, uses an Attendance base if available, organizes stops geographically, and checks configurable travel/visit constraints.',
'Monthly planning allocates customers over month dates and respects dealer plan dates and per-day settings. Plans can be approved/locked and exported.',
'Road routing is used when available. If unavailable, a straight-line estimate may be shown and is labeled as approximate. The suggested route is a planning aid.',
'Actual Check-In rows can be matched to planned visits within a configurable radius. A match indicates location correspondence, not a performance judgment.'
])

doc.add_heading('12. Check-in Analysis',level=1)
para('The integrity report groups rows by date + Emp ID + normalized location + normalized Type. Location precedence is Check-In Location, Company Name, then Dealer Channel Partner. Employee name is displayed but Emp ID is the grouping identity. Status levels are Normal (1 row), Duplicate (2–3), High Duplicate Activity (4–5), and Very High Duplicate Activity (6+).')
para('Available views include Overview, Employee Analysis, Location Analysis, Type Analysis, and Duplicate Verification. Filters include date range, employee, Emp ID, location, Type, and duplicate status. The verification CSV contains duplicate groups and first/last check-in time. Repeated patterns require review; the status does not establish that a check-in is false.')

doc.add_heading('13. Employee Tour Plan',level=1)
bullets([
'Builds a day-wise employee movement report from the union of Check-In and Attendance employee dates. Attendance Report is needed for reliable start/stop anchors.',
'Attendance start/stop positions are grouped into location clusters within 500 metres. The most repeated paired location is treated as the primary regular anchor. A different start/stop location is considered a temporary stay only when it recurs on at least two consecutive attendance dates.',
'Confidence: High at 5+ matched start/stop dates or 10+ observations; Medium at 2+ matched dates or 4+ observations; otherwise Low. Actual daily attendance endpoints are preferred; historical anchors may fill a missing endpoint and are flagged as inferred.',
'Planned Visits is the number of employee/day Check-In rows; source Check-Ins are not automatically deduplicated. Visit coordinates prefer Check-In GPS, then Check-Out GPS, then a matched Dealer Master point.',
'Expected KM covers start anchor → time-ordered visits → end anchor. If a required coordinate is unavailable, distance is not calculated. Road route is preferred; Haversine straight-line fallback is labeled estimated. Route audit exports show segments and coordinate source.'
])

doc.add_heading('14. Joint Working Report',level=1)
para('This add-on is a separate navigation tab. It reuses the currently loaded Check-In and Attendance reports and does not add another upload or alter existing report calculations. Set Date From/Date To and optionally search and multi-select BDO Name and Joint Working Name values; Select matching applies to the current search, Select all chooses every value, and Clear selects none. Select Generate Report to preview visit details and grouped date/BDO totals; Download Excel exports exactly two worksheets: Visit Details and Summary.')
table(['Report field / behavior','Source mapping and calculation'],[
('Eligibility and filters','Include only Check-In rows with Joint Working = YES within the selected inclusive date range. Optional searchable, multi-select BDO Name and Joint Working Name filters are applied before preview/export. All means all values; Clear means no values.'),
('Visit Details columns','S.No., Date, BDO Name, Start Time, Stop Time, Counter No., Check In, Check Out, Duration, Company Name, Type, Joint Working Name, Joint Working Designation.'),
('Attendance matching','Attendance Start Time and Stop Time match Employee ID + working date. Employee-name fallback is used only when Check-In Employee ID is unavailable. The preview states the loaded Attendance date coverage. Dates outside that coverage, or with no employee/date match, have blank times; no timing is inferred.'),
('Counters and ordering','Counter No. restarts at 1 for each BDO/date. Rows sort by date, BDO Name, then Check In time. Exact duplicate imported records are removed using employee/date/times and visit fields; repeat visits with distinct source values remain.'),
('Duration','Check Out minus Check In for valid nonnegative spans. Missing or invalid timestamps leave duration blank.'),
('Summary','Date, BDO Name, Total Visits, earliest valid Check In, latest valid Check Out; grouped per date and BDO with a final Grand Total visit count.'),
('Warnings','The preview reports unavailable Attendance, loaded Attendance date coverage, unmatched Employee IDs, BDO/date attendance gaps, missing Check-In/Check-Out values, exact duplicates removed, visit count, and BDO count.'),
('Excel formatting','Exactly two sheets: Visit Details and Summary. Both include a merged dark-blue title row, dark-blue white bold headers, alternating shading, borders, centered cells, sized columns, date/time/duration formats, filters, and frozen title/header rows.')],[2.0,5.45])

doc.add_heading('15. CHECKIN-OUT REPORT',level=1)
para('This is a separate navigation tab and does not change the Q1–Q3 Reports Dashboard, Manager-only Joint Working KPI, or Weekly Sales Performance calculations. It reuses the currently loaded Check-In workbook and adds no mandatory upload.')
table(['Report field','Source mapping and calculation'],[
('DATE / Month','Date; Month is derived from the parsed date.'),
('BDO NAME / STATE NAME','BDO NAME uses Sales User Name (or BDO Name). Assign one canonical Indian State/UT per employee-day, using the most frequent recognized State/State Name first, then the most frequent State/UT in Check-In/Check-Out Location. Filters therefore show individual names only. Location text must include a State/UT; coordinates are not sent externally. Unrecognized values display SOURCE DATA REQUIRED.'),
('CHECK IN TIME / CHECK OUT TIME','Check In / Check In Time and Check Out / Check Out Time. Employee-day displays the earliest valid check-in and latest valid check-out.'),
('TOTAL WORKING TIME','Elapsed span from earliest valid check-in to latest valid check-out for the employee-day; valid daily spans are summed. Average divides that total by employee-day rows with both valid timestamps and a nonnegative span no longer than 18 hours.'),
('COUNTER PLANNED','Fixed at 10 per employee-day; the workbook Counter Planned column is not used for this report.'),
('COUNTER VISITED','Count Check-In source rows whose Type is DEALER, OTHER/OTHERS, or ENQUIRY within the employee-day. This uses the Check-In Type field only; Type ID is not required for Counter Visited.'),
('CP VISIT','Distinct Type ID for Type CHANNEL PARTNER + DIRECT DEALER, counted separately from counters. Type ID is required for this unique count.'),
('TOTAL ORDER COUNT / SALE','Upload the separate Secondary Orders Excel/CSV in the uploader on this same tab. Order count is distinct Order ID / Order No / Invoice No matched to a Check-In employee-day by Date Created + employee ID (name fallback only when ID is missing). SALE sums Basic order value (Excel column V; legacy Basic Amount accepted) only. Other amount fields are ignored.'),
('REMARKS','Remark or Remarks; distinct nonblank notes from the employee-day are retained.'),
('Quality checks','00:00:00 requires source-convention validation and is not counted as valid. Negative spans and spans above 18 hours are flagged for review; source rows are not deleted. Red conditional formatting marks Check In after 10:30 AM, Check Out before 7:30 PM, working time below 7 hours, or Counter Visited below 8. Missing/invalid times do not trigger time-threshold formatting.'),
('Filters and exports','The order is heading/exports → filters → detail table → uploader, source notes, and KPI cards. Screenshot View in the heading opens all matching rows full-screen. Filters cover month, dates, BDO, state, managers, attendance, and remarks; they apply to cards, rows, and exports. CSV, Excel, and Print include all matches; Page Image saves the current page. The 13-column table supports sorting and pagination; cells are centered and columns scroll horizontally. Headers use blue, yellow, and green bands. Excel includes the merged blue report title, yellow identity headers, green metric headers, centered wrapped cells, grid borders, adjustable column widths, row alert shading, red rule-triggered values (check-in after 10:30, check-out before 19:30, work duration under 7 hours, and counters visited under 8), and brown pending or missing-source labels. SALE is displayed as a comma-separated whole number with no trailing decimal. The workbook is a formatted snapshot of all currently filtered rows.')],[2.05,5.4])
para('KPI cards show Unique BDOs, Employee-day records, Valid Check-Ins, Valid Check-Outs, Total and Average Working Time, Total Counters Planned, Total Counters Visited, Counter Achievement %, Total CP Visits, Total Order Count, Total Sales, and records with missing/invalid attendance timestamps. Counter Planned is 10 for each employee-day. Counter Achievement is Total Counters Visited ÷ Total Counters Planned × 100 when planned is greater than zero. Missing source values are not converted to zero. For secondary orders, rows outside the uploaded file date range remain pending; rows within the range with no matched order show zero. Duplicate Order IDs are counted once, unmatched orders are excluded and reported in uploader audit counts, and missing Basic Order Value prevents a complete sales total.')

doc.add_heading('16. Inputs, storage, and interpretation',level=1)
table(['Input','Used for','Important field behavior'],[
('Check-In / Check-Out workbook','All check-in dashboards and KPIs.','Date, employee, ID, designation, Type, Joint Working fields, distributor fields, Type ID, sales type, order count/value and GPS are used where present.'),
('Attendance Report','Dashboard enrichments, Tour Plan anchors, Employee Tour Plan, Joint Working Report.','Start/Stop time, GPS, employee ID, date, Google KM, address and manager context. Joint Working Report uses exact employee ID/date matching; no attendance time is inferred.'),
('Dealer Master','Tour Plan and optional check-in GPS matching.','Company/customer identity, account/customer code, assignments, plan dates, beat, address, GPS.'),
('Secondary Order Report (Weekly Sales Performance uploader)','Weekly Sales Q.4 order count, Q.5 total order amount, and Average Order Value; also supplies order count and sale to CHECKIN-OUT REPORT.','Requires a unique Order ID/Order No/Invoice No, Date Created or supported order date, Dealer ID, Order Type, Status, and Basic Order Value. Weekly Q.4/Q.5 match same-day Joint Working = YES Check-Ins with approved Manager/Territory and Executive/BDO designations across the employee and named joint partner, in either direction by counter identity, VISIT ORDER, and APPROVED or PENDING status. Inquiry conversions require the same date, normalized counter name, full mobile and puncher identity. The puncher may be the Check-In employee or named joint partner. The upload is browser-memory only and is cleared on refresh/close.'),
('NCOT Report (Weekly Sales Performance uploader)','Weekly Sales Performance · New Retailer Added actual and audit.','Supports Dealer Created Date, Employee Code, Assign User, Dealer ID, Company Name, Month, and First Order Date. Employee Code is preferred; Assign User is the name fallback. The normal rule requires a creation time later than a same-day Joint Working = YES Check-In. For November 2026, management-confirmed Dealer IDs RET-100739 and 76762 count using NCOT Month and First Order Date; audit rows label this exception. Upload is browser-memory only and cleared on refresh/close.'),
('Holiday Report (Comp-Off Records uploader)','Comp-Off National Holiday calendar and displayed Day Type names.','Reads Holiday Date and Holiday Name from Excel/CSV; if Holiday Type is present, only NATIONAL rows are imported. Excel dates, ISO, and day-first dates are accepted. The source file is discarded after parsing; deduplicated dates and holiday names are saved in this browser.'),
],[1.65,2.5,3.3])
para('The app processes Excel/CSV in the browser. Uploaded report files, including NCOT, remain in page memory only and are cleared on refresh or close; weekly plans, manual actuals, and appearance are saved locally. Route display uses map tiles and route calculation may send coordinates to the configured public routing service; workbook rows and employee names are not needed for that route request. Routing availability can affect whether distance is road-based or estimated.')

doc.add_heading('17. Reconciliation checklist',level=1)
numbered([
'Confirm the current Check-In workbook name and the selected month.',
'Confirm source Date values and whether they are Excel dates or day-first text. Verify any blank/invalid date audit rows.',
'Confirm exact source headers and designation/type/sales-type values. Check for comma-separated designation tokens and whitespace/case variants.',
'For identity-based counts, compare Emp ID first; use normalized name only when Emp ID is blank. Identify blank identities separately.',
'Check each report’s own eligibility list and exclusions. Do not copy the territory-inclusive list into the original Manager-only KPI.',
'For unique calculations, review the displayed grouping key and scope: Manager + date (Q1) or global distributor by week (Q2).',
'Compare the weekly breakdown and source-row audit before comparing totals. Half-month KPI values equal W1+W2 or W3+W4 as applicable.',
'If an expected reference differs, retain the source-driven actual, document the exact rows/rules responsible, and do not hardcode actuals to force a match.'
])

doc.add_heading('18. Comp-Off Records',level=1)
para('Comp-Off Records is a separate employee-wise ledger. It reads the currently loaded Check-In and optional Attendance reports; it does not alter Check-In, Attendance, or any existing KPI calculation. It combines employee identity and date, preferring Employee Code/Emp ID and using a normalized name only when an ID is missing. Duplicate source rows for the same employee/date produce one record.')
bullets([
'Sundays are detected from the calendar. The supplied 2026 Holiday Report has 12 preconfigured NATIONAL dates and their Holiday Names. For other years, default Indian National Days are January 26, August 15, and October 2 for each year found in the loaded reports. Use the date control or Upload Holiday Report to add more dates. Excel/CSV files must have a Holiday Date column; Holiday Name is shown in Day Type when present. When Holiday Type is present, only rows marked NATIONAL are imported. Date values may be Excel dates, ISO dates, or day-first dates such as 26-01-2026. Imported dates and names are saved in this browser.',
'A valid Check-In timestamp on a Sunday or configured National Holiday marks the employee PRESENT, marks Comp-Off ELIGIBLE, and creates a Pending record. The record includes the employee, working date, day type, Check-In status, attendance decision, travel start/stop and duration when available, eligibility, and Comp-Off status.',
'Attendance Report Status is carried into the Comp-Off ledger for matching employee/date rows. P is displayed in green and WO in red. WO is marked NOT ELIGIBLE and no Comp-Off is granted. A source P without a valid Check-In is displayed as P, but does not independently grant Comp-Off; the no-Check-In travel review rules still determine eligibility.',
'When no valid Check-In exists, Attendance Start Time and Stop Time are used to evaluate travel. A night departure at or after 9:00 PM that ends by noon the next day is marked Review Required and is not marked Present; confirm that travel was toward home to apply Leave under policy. An evening Stop Time is treated as Leave. Travel under four hours on a Sunday/National Holiday is flagged for destination review. Because uploaded reports do not include employee home locations, only confirmed home travel should be retained as Week Off / National Holiday with no Comp-Off.',
'A no-Check-In case without a source P status or enough travel detail for one of the stated decisions is marked REVIEW REQUIRED. It remains in the ledger for review and does not create an eligible Comp-Off award.',
'Eligible records default to Pending. Users can change the status to Availed or Expired. Records and status changes are saved in this browser and retained when later uploads refresh the generated ledger; uploads themselves remain session-only.',
'Search by employee, filter by date and status, and download the filtered records as CSV or Excel from the ledger header, or use Print. Excel keeps the report columns and colors, including the blue header, yellow review rows, green P status, and red WO status. Travel Start and Travel Stop appear as separate columns. Exported values reflect the displayed filter scope.'
])
para('The configured holidays are not a complete future calendar. The supplied 2026 Holiday Report contributes 12 default dates; later dates can be entered individually or imported from a Holiday Report in Comp-Off Records. Travel data does not identify an employee home location; short-trip cases remain under review until home travel is confirmed, and no ambiguous no-Check-In case is marked Present from travel alone. Leave labels are informational and do not change leave balances.')

doc.add_heading('19. Location Master',level=1)
para('Location Master is a browser-only data module. The India Post office directory is bundled with the application from the All-India-Pincode-Directory GitHub source and loaded on demand when the module is opened. The application does not contact GitHub at runtime and does not require a database server.')
bullets([
'Dashboard totals are calculated from loaded records: unique six-digit PIN codes, non-empty State/UT labels, districts, office/city names, talukas, and total source rows. Data quality indicators count invalid PINs, incomplete location rows, repeated exact location rows, and PIN codes that map to more than one source location.',
'Location Records retains every source post-office row. Search across the row fields or use the separate State, District, City, Taluka, and PIN filters. Sort by a visible field, choose 25, 50, 100, or 500 rows per page, and clear filters to reset the view.',
'The full directory export contains every source post-office record in exactly this column order: Country, State, District, City, Taluka, Pincode. Country is India; City is the source post-office name and Pincode is exported as six-digit text. CSV and Excel are available. The one-row-per-PIN export uses the first valid source row for each exact PIN as the representative. Source rows are retained separately because one PIN may cover multiple post offices or sub-district locations; the dashboard reports ambiguous PIN counts. The directory’s original spelling and missing values are not silently corrected or filled.',
'Import CSV, Excel, or JSON in the Import Data tab. The app recognizes common PIN, state, district, city/post office, and taluka headings, parses large files in a background worker, validates the six-digit PIN field, then shows a preview and duplicate/rejected counts before Confirm Import. Exact source-field duplicates are skipped; other source rows are added without replacing existing entries. Added rows persist in browser IndexedDB and import summaries in local storage.',
'Use Download full India PIN Master · CSV or Excel to export the entire bundled directory. Both contain the exact six requested fields: Country, State, District, City, Taluka, Pincode. Filtered and one-row-per-PIN CSV/Excel exports are also available. PIN values are strings and the Excel PIN column is formatted as text to preserve leading zeros.',
'When the Check-In source includes a PIN/Postal Code field, the Dashboard matches its exact normalized six-digit value against the directory. The source PIN, GPS coordinates, address, and Check-In location are left unchanged. The visit table shows the directory match separately and flags unmatched or ambiguous PINs. Geographic Dashboard filters search matched directory fields. No PIN is derived from GPS or approximate address text.',
'If the Check-In source has no usable PIN, the visit is shown as having no exact PIN match. Correct the source workbook or use a verified PIN before relying on geographic enrichment; the directory does not guess an assignment.'
])
para('The bundled source contains 154,797 office records with 19,100 unique valid PIN codes. In the source as bundled, 17,206 PIN codes occur with multiple location rows. These source counts are descriptive; the dashboard recomputes counts from the records currently loaded, including user imports.')
para('Source: https://github.com/saravanakumargn/All-India-Pincode-Directory')

doc.add_heading('20. Item Master Mapping',level=1)
para('Open Item Master Mapping. Choose the official master. In browser storage, the first master saves automatically. For an existing master or shared storage, select Save master version to confirm the change. Replace master creates a new version from the file. Update by SKU adds or updates records while retaining other SKUs. Duplicate SKUs are rejected. Master history and mapping rules lets you activate an earlier version and edit the dictionaries and scoring weights.')
bullets([
'Choose distributor reports in XLSX, XLS or CSV format and enter a unique distributor ID or name for each. Mapping starts automatically when a saved master and distributor files are ready. Use Map products to retry or remap after changing settings. Header detection checks the first 100 rows. The original source row numbers and fields are retained. Store codes as text in Excel. Dates and numeric master codes beyond Excel precision must be corrected in the source.',
'Matching checks full SKUs, embedded models, variants, normalized names and technical specifications. It considers brand, colour and specification conflicts. A legacy model alias produces a review candidate. Ambiguous BL is resolved only when the available model variants establish one colour. Preferred finish and colour can suggest a variant for review. Set either preference to No default to disable it.',
'Filter by status, group, brand or minimum score. Review displays source and master details, candidate evidence and conflicts. Search the master to replace a candidate. Enter a reason to approve or reject. An explicit checkbox and reason are required to approve a conflict. Approve exact matches saves the eligible exact matches for the selected distributor.',
'Approved mappings are reused for the same distributor and source identity after checking the current master. Changed master descriptions or groups prevent reuse. The dashboard shows code coverage and approval rate separately. These measures do not establish matching accuracy without independently verified labels.',
'Original DS export updates only approved rows in the selected existing Alias, DMS Master Code or DMS Code column. Acknowledge retained values for unresolved rows before a partial export. Other workbook parts and cells are preserved. Formula destinations, signed workbooks, binary XLS and non-UTF-8 CSV are rejected. Save a copy of binary XLS as XLSX before using original DS export.',
'Detailed report includes candidates, evidence and a summary. Approved CRM Excel contains approved mappings and a Mapping Summary worksheet. Check the destination CRM field requirements before import.',
'By default the master, versions and approvals persist in this browser using IndexedDB. Distributor workbooks remain in page memory. Clearing browser data removes local storage. Shared deployment requires the optional Item Master server and an API URL configured at build time. The server stores master records, approvals and audit history in SQLite. Authorized reviewers can approve or reject, and administrators can manage versions and rules. Follow docs/ITEM_MASTER_V2_DEPLOYMENT.md for HTTPS, access tokens and backup procedures.'
])

doc.add_heading('Appendix A. Configured designation and exclusion lists',level=1)
para('Lists below are normalized exact values from the current business-rule configurations. The list named by a report section governs that report; the lists are not interchangeable.')
doc.add_heading('A1. Original Manager-only Q1/Q2 Sales User designations',level=2)
para('GM - SALES; DGM-SALES; AGM-SALES; SR.MANAGER-SALES (9); MANAGER-SALES; MANAGER-SALES (4); DEPUTY MANAGER-SALES; DEPUTY MANAGER-SALES (4); ASSISTANT MANAGER-SALES; ASSISTANT MANAGER-SALES (4); ASSISTANT MANAGER-SALES (NBD); ASSISTANT MANAGER-SALES (NBD) (4); SR. ASSISTANT MANAGER-SALES.')
doc.add_heading('A2. Original Manager-only eligible Joint Working designations',level=2)
para('EXECUTIVE-SALES; EXECUTIVE-SALES (4); BUSINESS DEVELOPMENT OFFICER; BUSINESS DEVELOPMENT OFFICER (4); SR. EXECUTIVE-SALES; SR. EXECUTIVE-SALES (4).')
doc.add_heading('A3. Territory designations added only to the copied Manager + Territory KPI',level=2)
para('SR. TERRITORY SALES INCHARGE (4); TERRITORY SALES INCHARGE; TERRITORY SALES INCHARGE (4); TERRITORY SALES MANAGER; TERRITORY SALES MANAGER (4); TERRITORY SALES OFFICER; TERRITORY SALES OFFICER (4); TERRITORY SALES OFFICER (NBD) (4).')
doc.add_heading('A4. Dedicated Q1–Q2 Reports Manager + Territory Senior list',level=2)
para('The list is the combined set in A1 and A3. Q1 accepts any approved Executive/BDO token from: EXECUTIVE-SALES; EXECUTIVE-SALES (4); BUSINESS DEVELOPMENT OFFICER; BUSINESS DEVELOPMENT OFFICER (4); SR. EXECUTIVE-SALES; SR. EXECUTIVE-SALES (4); SR. EXECUTIVE-BACKOFFICE.')
doc.add_heading('A5. Q1–Q3 report Q3 Senior list',level=2)
para('DEPUTY MANAGER-SALES; DEPUTY MANAGER-SALES (4); MANAGER-SALES; MANAGER-SALES (4); ASSISTANT MANAGER-SALES; ASSISTANT MANAGER-SALES (4); ASSISTANT MANAGER-SALES (NBD) (4); AGM-SALES; SR.MANAGER-SALES (9); DGM-SALES. Reports specifying Zonal Manager exclusions also omit SHOBHIT GOEL; OTHERS; ARCHIT GARG; SHANTANU ATTARY.')

doc.add_page_break()
doc.add_heading('Appendix B. Formula summary',level=1)
table(['Output','Formula / unit of count'],[
('Original KPI Q1','Sum by Manager of count(distinct date) for eligible rows within each week.'),
('Original KPI Q2','Count(qualifying source rows where Type is DEALER, OTHER/OTHERS, or ENQUIRY). No duplicate removal.'),
('Original KPI Q3','Count(distinct normalized distributor identifier) per week across eligible rows.'),
('Dedicated Manager + Territory Q1 report','Count(distinct employee identity + date) per week represented by qualifying Manager + Territory Q.2 Check-Ins. It uses the same source and filter rule as Weekly Sales Performance, including DEALER, OTHER/OTHERS, or ENQUIRY types.'),
('Dedicated Q2 report','Count(distinct normalized distributor identifier) per week globally across eligible Managers, Type CHANNEL PARTNER.'),
('Weekly SSP','Count(distinct eligible employee identity) per week where Joint Working = YES.'),
('Weekly joint-working days','Count(distinct eligible employee identity + date) per week represented by qualifying Manager + Territory Q.2 Check-Ins.'),
('Weekly retailers visited','Counts the Manager + Territory Q.2 source rows: Joint Working = YES, named partner, eligible Sales User designation, at least one approved Executive/BDO Joint Working Designation token, and Type DEALER, OTHER/OTHERS, or ENQUIRY.'),
('Weekly orders','Count distinct matched Order IDs per week. VISIT ORDER with APPROVED or PENDING status must match the same date and counter to a Joint Working = YES Check-In with one approved Manager/Territory designation and one approved Executive/BDO designation across the employee and named joint partner, in either direction. Executive + BDO, Executive + Executive and BDO + BDO are excluded. Dealer IDs match Type IDs; inquiry conversions require the same date, normalized counter name, full mobile and puncher identity. Multiple inquiry IDs with the same normalized name and mobile can identify one counter. Each Order ID counts once. Use the inquiry review CSV for candidates with incomplete or conflicting evidence. The ZM reconciliation separately counts distinct counters and counter-days.'),
('Weekly amount / AOV','Amount = sum Basic Order Value from the same unique matched Secondary Order Report orders, rounded up. AOV = amount ÷ matched unique Order IDs, rounded up.'),
('Weekly actual audit contributions','SSP and employee-days contribute 1 for the first distinct identity/key and 0 for duplicate rows; retailer visits contribute 1 per Q.2 row; Q.4 contributes 1 per unique matched Order ID; Q.5 contributes the matched report Basic Order Value once per unique Order ID. AOV exports amount and matched Order ID contributions.'),
('Month Total column','For additive KPIs, sums the four weekly actuals. Average Order Value is the weighted monthly Total Order Amount ÷ monthly order count, rounded up. Old Retailer totals require all four weekly manual actuals; New Retailer total uses NCOT calculated weeks when an NCOT report is loaded, otherwise all four manual weeks are required. Missing calculated weekly values keep their month total Pending.'),
('Retailer manual actuals','Old Retailer Retained is entered by week. New Retailer Added manual entries are used only when no NCOT report is loaded. Blank manual values are Pending; NCOT detail exports include source rows and match/exclusion reasons.'),
('Check-In/Check-Out employee-day','Group by Emp ID + parsed date. Rows without an Emp ID remain separate rather than being deduplicated by BDO name + date; unique BDO display may still use normalized names.'),
('Counter / CP visits','Counter Visited counts Check-In rows by Type: DEALER, OTHER/OTHERS, or ENQUIRY. CP Visit counts distinct Type ID values for CHANNEL PARTNER + DIRECT DEALER.'),
('Check-In/Check-Out working time','Earliest valid Check In to latest valid Check Out; daily spans over 18 hours and negative spans are excluded from valid total and flagged.')],[1.7,5.75])

# keep heading with next paragraph and table rows together as practical
for p in doc.paragraphs:
    if p.style.name.startswith('Heading'):
        p.paragraph_format.keep_with_next=True

doc.core_properties.title='Check In Route Analytics Dashboard SOP'
doc.core_properties.subject='Dashboard inventory and calculation rules'
doc.core_properties.author='Check-In Route Analytics'
doc.save(out)
print(out)
