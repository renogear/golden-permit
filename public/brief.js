/* Golden Permit: project brief.
   Address + authority + project type + application date -> one page of what governs the project,
   each line with its source. Values the person types (zoning numbers) are labeled as theirs.
   The saved brief feeds the plan check: code edition by application date, and setback minimums. */
(function () {
  'use strict';
  var KEY = 'gp:brief:v1';
  var CHECKED = 'December 4, 2026';

  var S = {
    hsc: { t: 'Cal. Health & Safety Code §18938.5', u: 'https://leginfo.legislature.ca.gov/faces/codes_displaySection.xhtml?lawCode=HSC&sectionNum=18938.5' },
    bsc: { t: 'California Building Standards Commission, Title 24 codes', u: 'https://www.dgs.ca.gov/bsc/codes' },
    bsc2501: { t: 'CBSC Information Bulletin 25-01 (July 1, 2025)', u: 'https://www.dgs.ca.gov/-/media/Divisions/BSC/06-News/Information-Bulletins/2025/BSC-Bulletin-25-01-FINAL.pdf' },
    adu: { t: 'Cal. Gov. Code §66314(d)(7)', u: 'https://leginfo.legislature.ca.gov/faces/codes_displaySection.xhtml?lawCode=GOV&sectionNum=66314' },
    sj352: { t: 'San José Form #352, Single-Family Plan Set Instructions (11/05/2024)', u: 'https://sanjoseca.gov/home/showpublisheddocument/107050/638664092003500000' },
    sj211: { t: 'San José Bulletin #211, ADU Building Plan Requirements (8/20/2024)', u: 'https://sanjoseca.gov/home/showpublisheddocument/39040' },
    sjz: { t: 'San José Zoning Code, Municipal Code Title 20', u: 'https://www.sanjoseca.gov/your-government/departments-offices/planning-building-code-enforcement/planning-division/ordinances-proposed-updates/zoning-code-title-20' },
    btv8: { t: 'Burlington Code of Ordinances, Chapter 8, §8-2', u: 'https://www.codepublishing.com/VT/Burlington/html/Burlington08/Burlington0801.html' },
    btvcodes: { t: 'City of Burlington, adopted codes page', u: 'https://burlingtonvt.gov/node/710' },
    rbes: { t: 'Vermont Public Service Department, Residential Building Energy Standards', u: 'https://publicservice.vermont.gov/efficiency/building-energy-standards/residential-building-energy-standards' },
    cdo: { t: 'Burlington Comprehensive Development Ordinance (amended eff. 6/4/2024)', u: 'https://burlingtonvt.gov/PZ/CDO' },
    btvtime: { t: 'City of Burlington, zoning permit review times', u: 'https://burlingtonvt.gov/node/111' },
    fwirc: { t: 'Fort Worth City Code §7-61, Residential Code', u: 'https://codelibrary.amlegal.com/codes/ftworth/latest/ftworth_tx/0-0-0-8127' },
    fwcodes: { t: 'City of Fort Worth, Building & Energy Codes', u: 'https://www.fortworthtexas.gov/departments/development-services/permits/building-energy-codes' },
    fwtime: { t: 'City of Fort Worth, Review Timeframes', u: 'https://www.fortworthtexas.gov/departments/development-services/permits/review-timeframes' },
    fwx: { t: 'City of Fort Worth, Permits (Expedited Plan Review, X Team)', u: 'https://fortworthtexas.gov/developmentservices/permits/' },
    fwcode: { t: 'Fort Worth Code of Ordinances (Appendix A: Zoning Regulations)', u: 'https://codelibrary.amlegal.com/codes/ftworth/latest/ftworth_tx/0-0-0-8110' },
    dalcodes: { t: 'City of Dallas, current codes and ordinances', u: 'https://dallas.gov/departments/sustainabledevelopment/buildinginspection/Pages/know_code.aspx' },
    dalquick: { t: 'City of Dallas, Residential Development Quick Guide', u: 'https://dallas.gov/departments/sustainabledevelopment/DCH%20documents/Residential%20%20Development%20Quick%20Guide.pdf' },
    dalrsvp: { t: 'City of Dallas, Service First Bulletin #201 (RSVP), rev. 10/01/2024', u: 'https://dallas.gov/departments/sustainabledevelopment/DCH%20documents/Service_First_Bulletins/Service_First_Bulletin%20_201_Final_10.01.2024.pdf' },
    dalguide: { t: 'City of Dallas, 2025–2026 Development Guide', u: 'https://dallascityhall.com/departments/sustainabledevelopment/DCH%20documents/2025%20-2026-%20Development%20Guide%20%20FINAL%20DRAFT.pdf' },
    mckcodes: { t: 'City of McKinney, Building Inspections notices', u: 'https://www.mckinneytexas.org/263/Notices' },
    mckudc: { t: 'McKinney Unified Development Code (current PDF March 3, 2026)', u: 'https://www.mckinneytexas.org/285/Unified-Development-Code' },
    nctcog: { t: 'NCTCOG regional code amendments', u: 'https://www.nctcog.org/envir/regional-building-codes/amendments' },
    txlgc: { t: 'Texas Local Government Code, Chapter 214', u: 'https://statutes.capitol.texas.gov/GetStatute.aspx?Code=LG&Value=214.212' },
    bps: { t: 'U.S. Census Bureau, Building Permits Survey, place files Jan–Oct 2026', u: 'https://www2.census.gov/econ/bps/Place/' },
    fl8: { t: 'Florida Building Commission', u: 'https://floridabuilding.org/c/Default.aspx' },
    fl9: { t: 'Miami-Dade County notice, Florida Building Code 9th Edition', u: 'https://www.miamidade.gov/resources/economy/building/documents/fbc-ninth-code-change.pdf' },
    fl7: { t: 'Charlotte County, FL, building codes history', u: 'https://www.charlottecountyfl.gov/departments/community-development/building-construction/building-codes.stml' },
    tampa: { t: 'City of Tampa, 9th Edition announcement', u: 'https://www.tampa.gov/sites/default/files/document/2026/building_code_announcement_2026_9th-edition_ada.pdf' },
    ncosfm: { t: 'NC Office of State Fire Marshal, Codes – Current and Past', u: 'https://www.ncosfm.gov/index%2Ephp/codes/codes-current-and-past' },
    ncdelay: { t: 'NC OSFM, 2024 State Building Code delayed (April 7, 2025)', u: 'https://ncosfm.gov/news/press-releases/2025/04/07/north-carolina-delays-implementation-2024-state-building-code' },
    ga18: { t: 'Georgia DCA, IRC amendments (2018 edition, rev. January 1, 2024)', u: 'https://dca.georgia.gov/document/publications/irc2024amendmentspdf/download' },
    gadca: { t: 'Georgia DCA, current state minimum standard codes', u: 'https://dca.georgia.gov/document/document/grey-sheet-ib-codes-info-sheetpdf/download' },
    ga26: { t: 'City of Pooler, GA, notice of codes effective January 1, 2026', u: 'https://www.pooler-ga.gov/news/public-notice-new-mandatory-state-codes-and-georgia-amendments-effective-january-1-2026/' },
    scbcc: { t: 'South Carolina Building Codes Council, code adoption', u: 'https://llr.sc.gov/bcc/BCAdoption.aspx' },
    sc24: { t: 'SC Building Codes Council, 2024 modification index', u: 'https://llr.sc.gov/bcc/PDFfiles/2024%20Final%20Modification%20Index%20with%20Hyperlinks.pdf' },
    scinfo: { t: 'SC Building Codes Council, building codes in effect', u: 'https://www.llr.sc.gov/BCC/PDFfiles/Building%20Codes%20in%20Effect%20for%20South%20Carolina.pdf' },
    vadhcd: { t: 'Virginia DHCD, building codes', u: 'https://dhcd.virginia.gov/codes' },
    vausbc: { t: '13VAC5-63-30, application of the USBC', u: 'https://law.lis.virginia.gov/admincode/title13/agency5/chapter63/section30/' },
    in1: { t: 'Indiana FPBSC rules (675 IAC 14-4.4, 2020 Indiana Residential Code)', u: 'https://www.in.gov/dhs/fire-and-building-safety/fpbsc-rules/' },
    in2: { t: 'Indiana DHS, adoption of the 2020 Indiana Residential Code', u: 'https://secure.iot.in.gov/dhs/files/Adoption-and-Implementation-of-2020-Indiana-Residential-Code.pdf' },
    oh1: { t: 'Ohio Board of Building Standards, RCO Chapter 1 commentary', u: 'https://dam.assets.ohio.gov/image/upload/com.ohio.gov/documents/RCOChapter1Commentary.pdf' },
    oh2: { t: 'Ohio Administrative Code 4101:8 (Residential Code of Ohio)', u: 'https://codes.ohio.gov/ohio-administrative-code/4101:8' },
    wa1: { t: 'WAC 51-51-008, implementation', u: 'https://lawfilesext.leg.wa.gov/Law/WACArchive/2024/pdf/WAC%20%2051%20-%2051%20%20CHAPTER/WAC%20%2051%20-%2051%20-008.pdf' },
    wa2: { t: 'WSR 26-10-071, proposed 2024 IRC adoption', u: 'https://lawfilesext.leg.wa.gov/law/wsr/2026/10/26-10-071.htm' },
    mi1: { t: 'Michigan LARA, code books (current codes)', u: 'https://www.michigan.gov/lara/bureau-list/bcc/rules-acts/codes/code-books' },
    mi2: { t: 'Michigan LARA, rules currently open', u: 'https://michigan.gov/lara/bureau-list/bcc/rules-acts/rules/currently-open' },
    ut1: { t: 'Utah Code 15A-2-103', u: 'https://le.utah.gov/xcode/Title15A/Chapter2/C15A-2-S103_2026050620270101.html' },
    wi1: { t: 'Wisconsin DSPS, Uniform Dwelling Code', u: 'https://dsps.wi.gov/Pages/Programs/UDC' },
    wi2: { t: 'Wis. Admin. Code SPS 320 (scope)', u: 'https://docs.legis.wisconsin.gov/document/administrativecode/SPS%20320.01(1)' },
    nj1: { t: 'NJ DCA, 2024 model codes adopted August 17, 2026', u: 'https://www.nj.gov/dca/news/news/2026/approved/20261109.shtml' },
    nj2: { t: 'NJ DCA, 2021 I-Codes adoption (effective September 6, 2022)', u: 'https://www.nj.gov/dca/divisions/codes/codreg/pdf_rule_adoptions/2021_ICode_2020_NEC_adopt.pdf' },
    nj3: { t: 'NJ DCA, UCC grace period guidance', u: 'https://www.nj.gov/dca/codes/codreg/pdf_misc_codes/grace_period_ex.pdf' },
    la1: { t: 'LAC 17:I.107 (Louisiana, International Residential Code)', u: 'https://regulations.justia.com/states/louisiana/title-17/part-i/chapter-1/section-i-107' },
    la2: { t: 'Louisiana State Uniform Construction Code Council', u: 'https://lsuccc.dps.louisiana.gov' },
    ny1: { t: 'NY Department of State, 2025 Uniform Code adoption', u: 'https://dos.ny.gov/notice-adoption' },
    ny2: { t: 'NY DOS, 2025 Uniform Code adoption memo', u: 'https://dos.ny.gov/system/files/documents/2026/02/2025-uniform-code-adoption.pdf' },
    or1: { t: 'Oregon BCD, 2026 ORSC adoption (effective October 1, 2026)', u: 'https://www.oregon.gov/bcd/laws-rules/Documents/20261001-2026orsc-adoption-pr.pdf' },
    or2: { t: 'Oregon BCD, 2023 ORSC summary of amendments', u: 'https://oregon.gov/bcd/codes-stand/Documents/23orsc-summaryofamendments.pdf' },
    ky1: { t: 'Kentucky DHBC, codes currently adopted', u: 'https://dhbc.ky.gov/Documents/Find%20Currently%20Enforced%20Code.pdf' },
    ky2: { t: '815 KAR 7:125, Kentucky Residential Code', u: 'https://apps.legislature.ky.gov/law/kar/titles/815/007/125' },
    pa1: { t: 'Pennsylvania L&I, Uniform Construction Code', u: 'https://www.pa.gov/agencies/dli/programs-services/labor-management-relations/bureau-of-occupational-and-industrial-safety/uniform-construction-code-home' },
    pa2: { t: 'Penn State PHRC, PA UCC status', u: 'https://phrc.psu.edu/Industry-Education/Resources/Uniform-Construction-Code.aspx' },
    pa3: { t: 'City of Philadelphia, 2021 I-Code transition', u: 'https://www.phila.gov/documents/2021-i-code-transition-materials/' },
    mn1: { t: 'Minnesota DLI, 2020 Minnesota State Building Codes', u: 'https://www.dli.mn.gov/business/codes-and-laws/2020-minnesota-state-building-codes' },
    mn2: { t: 'Minnesota DLI, 2020 Minnesota Residential Code fact sheet', u: 'https://www.dli.mn.gov/sites/default/files/pdf/fs-2020-residential-code.pdf' },
    ma1: { t: 'Mass.gov, Tenth Edition of the State Building Code (780 CMR)', u: 'https://www.mass.gov/handbook/tenth-edition-of-the-ma-state-building-code-780' },
    ma2: { t: 'Mass.gov, 10th Edition preamble (concurrency period)', u: 'https://www.mass.gov/doc/10th-edition-780-cmr-preamble/download' },
    nm1: { t: '14.7.3 NMAC, 2021 New Mexico Residential Building Code', u: 'https://www.srca.nm.gov/parts/title14/14.007.0003.html' },
    me1: { t: 'Maine, MUBEC building codes page', u: 'https://www.maine.gov/dps/fmo/building-codes' },
    me2: { t: 'Maine MUBEC Chapter 1 (administration and enforcement)', u: 'https://www.maine.gov/sos/sites/maine.gov.sos/files/inline-files/642c001.docx' },
    nh1: { t: 'NH State Fire Marshal, State Fire & Building Codes', u: 'https://firemarshal.dos.nh.gov/laws-rules-regulatory/fire-building-codes' },
    nh2: { t: 'NH Building Officials Association, 2021 codes implementation', u: 'https://cityofportsmouth.com/sites/default/files/2024-08/2021%20Codes%20Implementation%20Guidance.pdf' },
    ct1: { t: 'Connecticut DAS, Connecticut State Building Code', u: 'https://portal.ct.gov/das/home/office-of-state-building-inspector/connecticut-state-building-code/regulations' },
    ri1: { t: 'RI Building Code Commission, laws, rules and regulations', u: 'https://ribcc.ri.gov/forms-resources-and-e-permitting/laws-rules-and-regulations' },
    ri2: { t: '510-RICR-00-00-2, Rhode Island One & Two-Family Dwelling Code', u: 'https://rules.sos.ri.gov/regulations/Part/510-00-00-2' },
    mt1: { t: 'Montana Building Codes, current codes', u: 'https://bsd.dli.mt.gov/building-codes-permits/current-codes' },
    mt2: { t: 'Montana DLI, proposed 2026 updates to the State Building Code', u: 'https://dli.mt.gov/_docs/rules/2026-95.pdf' },
    id1: { t: 'Idaho Code 39-4109, application of codes', u: 'https://legislature.idaho.gov/statutesrules/idstat/Title39/T39CH41/SECT39-4109' },
    id2: { t: 'Idaho Code 39-4116, local adoption and enforcement', u: 'https://codes.findlaw.com/id/title-39-health-and-safety/id-st-sect-39-4116/' },
    ar1: { t: 'Arkansas Fire Prevention Code, 2021 edition (Ark. Code R. 015.01.22-005)', u: 'https://www.law.cornell.edu/regulations/arkansas/015-01-22-Ark-Code-R-SS-005' },
    ar2: { t: 'Arkansas DPS, Fire Prevention Code', u: 'https://dps.arkansas.gov/?p=32530' },
    md1: { t: 'Maryland Building Codes Administration, state building codes', u: 'https://labor.maryland.gov/labor/build/buildstatecodes.shtml' },
    md2: { t: 'COMAR 09.12.51.05, local amendments', u: 'https://www.law.cornell.edu/regulations/maryland/COMAR-09-12-51-05' },
    md3: { t: 'Maryland Energy Administration, building codes', u: 'https://energy.maryland.gov/pages/policy-energy-codes.aspx' },
    dc1: { t: 'DC Department of Buildings, 2017 DC Construction Codes', u: 'https://dob.dc.gov/node/1613981' },
    dc2: { t: 'DC Department of Buildings, code modernization (June 8, 2026)', u: 'https://dob.dc.gov/node/1833931' },
    tn1: { t: 'Tennessee SFMO, residential permits', u: 'https://www.tn.gov/commerce/fire/residential-permits.html' },
    tn2: { t: 'MTAS, opt-out cities', u: 'https://mtas.tennessee.edu/reference/opt-out-cities' },
    wv1: { t: 'West Virginia Code 15A-11-5', u: 'https://code.wvlegislature.gov/pdf/15A-11-5/' }
  };

  var KINDS = [
    ['new', 'New single-family home'],
    ['addition', 'Addition'],
    ['remodel', 'Remodel or alteration'],
    ['adu', 'ADU'],
    ['new-adu', 'New home with ADU']
  ];
  var hasADU = function (k) { return k === 'adu' || k === 'new-adu'; };

  /* California: the code in effect when the permit application is submitted applies (HSC 18938.5). */
  function caEdition(iso) {
    if (!iso) return null;
    if (iso < '2020-01-01') return { y: null, txt: 'Before 2020: an older edition applied. This brief covers applications from 2020 on.' };
    if (iso < '2023-01-01') return { y: 2019, from: 'January 1, 2020', to: 'December 31, 2022' };
    if (iso < '2026-01-01') return { y: 2022, from: 'January 1, 2023', to: 'December 31, 2025' };
    if (iso < '2029-01-01') return { y: 2025, from: 'January 1, 2026', to: 'December 31, 2028' };
    return { y: null, txt: 'After 2028 the next California edition applies. It hasn’t been published yet.' };
  }

  function caCodes(b) {
    var e = caEdition(b.date);
    if (!e) return { lead: null, rows: [] };
    if (!e.y) return { lead: e.txt, rows: [] };
    var y = e.y;
    var rows = [
      ['Residential Code (Title 24, Part 2.5)', y + ' California Residential Code', S.bsc],
      ['Energy Code (Part 6)', y + ' California Energy Code', S.bsc],
      ['Green Building (Part 11)', y + ' CALGreen', S.bsc],
      ['Electrical, Mechanical, Plumbing (Parts 3–5)', y + ' California Electrical, Mechanical and Plumbing Codes', S.bsc]
    ];
    return {
      lead: 'An application submitted ' + fmtDate(b.date) + ' falls in the ' + y + ' cycle (applications from ' + e.from + ' through ' + e.to + '). The codes in effect when the application is submitted are the ones that apply.',
      leadSrc: [S.hsc, S.bsc2501],
      rows: rows,
      edition: y
    };
  }

  var J = {
    ca: {
      name: 'California, other city or county (state code)', short: 'California (state code)', state: 'CA', check: true,
      codes: caCodes,
      local: function () { return [{ t: 'Cities and counties can adopt local amendments to the state codes. Look up the city’s building code ordinance before you draw.' }]; },
      rules: function (b) {
        var r = [];
        if (hasADU(b.kind)) r.push({ t: 'For a new-construction ADU, the city can’t require side or rear setbacks of more than 4 feet. Conversions of existing structures keep their existing setbacks. The city’s ADU ordinance sets the actual number.', s: [S.adu] });
        return r;
      },
      zoning: null,
      process: function () { return []; }
    },
    sj: {
      name: 'City of San José, CA', short: 'City of San José, CA', state: 'CA', check: true,
      codes: caCodes,
      local: function () { return [{ t: 'San José can amend the state codes locally. Check the city’s building code amendments for the cycle you apply in.' }]; },
      rules: function (b) {
        var r = [{ t: 'The City lists what a single-family plan set must include in Form #352. Golden Permit checks the set’s sheet list against it.', s: [S.sj352] }];
        if (hasADU(b.kind)) {
          r.push({ t: 'ADU plan sets follow Bulletin #211.', s: [S.sj211] });
          r.push({ t: 'For a new-construction ADU, the city can’t require side or rear setbacks of more than 4 feet. Conversions keep their existing setbacks.', s: [S.adu] });
        }
        return r;
      },
      zoning: { ord: S.sjz },
      process: function () { return []; }
    },
    btv: {
      name: 'City of Burlington, VT', short: 'Burlington, VT', state: 'VT', check: false,
      codes: function () {
        return {
          lead: 'Burlington adopts the Vermont Fire and Building Safety Code (City Code §8-2(a)). The City’s code page lists the 2015 International Building Code with the 2015 Vermont Fire & Building Safety Code, effective October 10, 2016. That page is undated, so confirm the current edition with the Department of Permitting & Inspections.',
          leadSrc: [S.btv8, S.btvcodes],
          rows: [
            ['Building', 'Vermont Fire and Building Safety Code, as adopted by the State', S.btv8],
            ['Energy', 'Vermont Residential Building Energy Standards (RBES). The 2024 RBES took effect July 1, 2024', S.rbes],
            ['Plumbing', '2015 International Plumbing Code with the Vermont Plumbing Rules (per the City’s code page)', S.btvcodes]
          ]
        };
      },
      local: function () { return [{ t: 'Which building code provisions apply to a one- or two-family project is a question to confirm with DPI before you draw.' }]; },
      rules: function () {
        return [
          { t: 'New or substantially altered dwellings where people sleep need hardwired, interconnected carbon monoxide detectors.', s: [S.btv8] },
          { t: 'RBES covers one- and two-family dwellings and multifamily buildings of three stories or less, including additions, alterations and renovations.', s: [S.rbes] }
        ];
      },
      zoning: { ord: S.cdo },
      process: function () {
        return [
          { t: 'Zoning permits decided by staff usually take a few days and up to 30 days. Development Review Board decisions can take 8 weeks or longer.', s: [S.btvtime] },
          { t: 'Every zoning decision has an appeal period: 15 days for staff decisions, 30 days for DRB decisions. You can apply for the construction permit only after it ends.', s: [S.btvtime] }
        ];
      }
    },
    fw: {
      name: 'City of Fort Worth, TX', short: 'Fort Worth, TX', state: 'TX', check: false,
      codes: function () {
        return {
          lead: 'Fort Worth’s Residential Code is the 2021 International Residential Code with local amendments.',
          leadSrc: [S.fwirc],
          rows: [
            ['Residential', '2021 International Residential Code, with Fort Worth amendments (City Code §7-61, §7-62)', S.fwirc],
            ['Energy', '2015 International Energy Conservation Code, with local amendments', S.fwcodes],
            ['Electrical', '2026 National Electrical Code, effective September 1, 2026', S.fwcodes]
          ]
        };
      },
      local: function () { return [{ t: 'Texas sets a statewide baseline residential code (Local Government Code §214.212) and lets cities adopt newer editions with amendments. Confirm the edition in effect when you apply.' }]; },
      rules: function () { return [{ t: 'Many North Texas cities adopt the NCTCOG regional amendments, so one set of amendments often covers several cities you work in.', s: [S.nctcog] }]; },
      zoning: { ord: S.fwcode },
      process: function () {
        return [
          { t: 'First review comments on a complete application: 7 business days (the City’s published target).', s: [S.fwtime] },
          { t: 'Expedited plan review (X Team) is offered for commercial or residential projects of any size, for an added fee.', s: [S.fwx] }
        ];
      }
    },
    dal: {
      name: 'City of Dallas, TX', short: 'Dallas, TX', state: 'TX', check: false,
      codes: function () {
        return {
          lead: 'Dallas adopted the 2021 International Code Council codes with Dallas amendments, effective May 12, 2023. The residential code is Chapter 57, the Dallas One- and Two-Family Dwelling Code.',
          leadSrc: [S.dalcodes],
          rows: [
            ['Residential', '2021 International Residential Code, with Dallas amendments (Chapter 57)', S.dalcodes],
            ['Energy', '2021 International Energy Conservation Code, with Dallas amendments (Chapter 59)', S.dalcodes]
          ]
        };
      },
      local: function () { return [{ t: 'Texas sets a statewide baseline residential code (Local Government Code §214.212) and lets cities adopt newer editions with amendments. Confirm the edition in effect when you apply.' }]; },
      rules: function () { return [{ t: 'Many North Texas cities adopt the NCTCOG regional amendments, so one set of amendments often covers several cities you work in.', s: [S.nctcog] }]; },
      zoning: { ord: S.dalguide, label: 'Dallas Development Code. The City’s Development Guide walks through it' },
      process: function () {
        return [
          { t: 'New single-family homes: 10 days for initial plan review (the City’s quick guide).', s: [S.dalquick] },
          { t: 'Rapid Single-Family VIP (RSVP): appointment-based review for qualifying new homes, duplexes and additions or remodels, designed to issue the permit the same day.', s: [S.dalrsvp] },
          { t: 'Applications go through DallasNow, which launched May 5, 2025.', s: [S.dalguide] }
        ];
      }
    },
    mck: {
      name: 'City of McKinney, TX', short: 'McKinney, TX', state: 'TX', check: false,
      codes: function () {
        return {
          lead: 'McKinney’s 2024 International Codes took effect October 1, 2025, with local amendments.',
          leadSrc: [S.mckcodes],
          rows: [
            ['Residential', '2024 International Residential Code, with McKinney amendments', S.mckcodes],
            ['Energy', '2024 International Energy Conservation Code, with McKinney amendments', S.mckcodes],
            ['Electrical', '2026 National Electrical Code, in effect September 1, 2026', S.mckcodes]
          ]
        };
      },
      local: function () { return [{ t: 'Texas sets a statewide baseline residential code (Local Government Code §214.212) and lets cities adopt newer editions with amendments. Confirm the edition in effect when you apply.' }]; },
      rules: function () { return [{ t: 'Many North Texas cities adopt the NCTCOG regional amendments, so one set of amendments often covers several cities you work in.', s: [S.nctcog] }]; },
      zoning: { ord: S.mckudc },
      process: function () { return []; }
    }
  };
  J.vt = {
    name: 'Vermont town', short: 'Vermont', state: 'VT', check: false,
    codes: function () {
      return {
        lead: 'Vermont’s Residential Building Energy Standards apply statewide. Whether this town also adopts a building code for one- and two-family homes isn’t verified here yet, so confirm with the town.',
        leadSrc: [S.rbes],
        rows: [['Energy', 'Vermont Residential Building Energy Standards (RBES). The 2024 RBES took effect July 1, 2024', S.rbes]]
      };
    },
    local: function () { return []; },
    rules: function () { return [{ t: 'RBES covers one- and two-family dwellings and multifamily buildings of three stories or less, including additions, alterations and renovations.', s: [S.rbes] }]; },
    zoning: null, process: function () { return []; }
  };
  J.tx = {
    name: 'Texas city or county', short: 'Texas', state: 'TX', check: false,
    codes: function (b) {
      var county = b.place && /unincorporated/i.test(b.place.n);
      return {
        lead: county
          ? 'This is an unincorporated county area. Texas counties regulate construction differently from cities, and this county’s rules aren’t verified here yet. Confirm with the county.'
          : 'Texas makes the International Residential Code the residential code for cities and lets each city adopt newer editions with local amendments. This city’s adopted edition isn’t verified here yet. Confirm it before you draw.',
        leadSrc: county ? null : [S.txlgc],
        rows: []
      };
    },
    local: function () { return []; },
    rules: function () { return []; },
    zoning: null, process: function () { return []; }
  };
  function stateProfile(o) {
    return {
      name: o.name, short: o.short, state: o.st, check: false,
      codes: function (b) { var r = o.codes(b.date || today()); return { lead: r.lead, leadSrc: r.src, rows: r.rows || [] }; },
      local: function () { return o.local ? [{ t: o.local }] : []; },
      rules: function () { return o.rules || []; },
      zoning: null, process: function () { return []; }
    };
  }
  J.fl = stateProfile({
    name: 'Florida city or county', short: 'Florida', st: 'FL',
    codes: function (d) {
      var ed = d < '2023-12-31' ? (d < '2020-12-31' ? null : ['7th Edition (2020)', 'December 31, 2020 through December 30, 2023', S.fl7]) : d < '2026-12-31' ? ['8th Edition (2023)', 'December 31, 2023 through December 30, 2026', S.fl8] : ['9th Edition (2026)', 'December 31, 2026 on', S.fl9];
      if (!ed) return { lead: 'Before December 31, 2020 an older edition of the Florida Building Code applied. This brief covers applications from then on.', rows: [] };
      return {
        lead: 'Florida has one statewide code. The edition in effect on the permit application date governs the work. An application on ' + fmtDate(d) + ' falls under the Florida Building Code, ' + ed[0] + ' (applications ' + ed[1] + ').',
        src: ed[2] === S.fl9 ? [S.fl9] : [ed[2], S.fl9],
        rows: [['Residential', 'Florida Building Code, Residential, ' + ed[0], ed[2]], ['Energy', 'Florida Building Code, Energy Conservation, ' + ed[0], ed[2]]]
      };
    },
    rules: [{ t: 'The 9th Edition (2026) takes effect December 31, 2026. Miami-Dade requires it for applications and plans submitted on or after that date; Tampa’s notice gives January 1, 2027. Ask the permit office how it dates applications filed that week.', s: [S.fl9, S.tampa] }]
  });
  J.nc = stateProfile({
    name: 'North Carolina city or county', short: 'North Carolina', st: 'NC',
    codes: function () {
      return {
        lead: 'North Carolina has one statewide code. The 2018 North Carolina State Building Code, including the 2018 NC Residential Code, remains in effect. The 2024 code has been adopted, but state law delays it until 12 months after the State Fire Marshal certifies it’s ready, and no date has been set.',
        src: [S.ncosfm, S.ncdelay],
        rows: [['Residential', '2018 North Carolina Residential Code', S.ncosfm], ['Coming', '2024 North Carolina State Building Code, effective date not yet set', S.ncdelay]]
      };
    }
  });
  J.ga = stateProfile({
    name: 'Georgia city or county', short: 'Georgia', st: 'GA',
    codes: function (d) {
      var n = d >= '2026-01-01';
      return {
        lead: 'Georgia’s State Minimum Standard Codes are mandatory statewide. ' + (n ? 'From January 1, 2026 the residential code is the 2024 International Residential Code with Georgia amendments.' : 'Before January 1, 2026 the residential code was the 2018 International Residential Code with Georgia amendments.') + ' Georgia removes the IRC’s energy, plumbing and electrical chapters and uses its own state minimum codes for those instead.',
        src: n ? [S.gadca, S.ga26] : [S.ga18, S.ga26],
        rows: [['Residential', n ? '2024 International Residential Code with 2026 Georgia amendments' : '2018 International Residential Code with Georgia amendments', n ? S.gadca : S.ga18], ['Energy, plumbing, electrical', 'Separate Georgia State Minimum Standard codes, not the IRC chapters', S.gadca]]
      };
    }
  });
  J.sc = stateProfile({
    name: 'South Carolina city or county', short: 'South Carolina', st: 'SC',
    codes: function (d) {
      var n = d >= '2027-01-01';
      return {
        lead: 'Every South Carolina municipality and county must enforce the codes the state Building Codes Council adopts. ' + (n ? 'For applications from January 1, 2027 the Council set the 2024 South Carolina Residential Code (the 2024 IRC with SC modifications). Confirm the date held, since the regulations went to the General Assembly for review.' : 'The 2021 South Carolina Residential Code (the 2021 IRC with SC modifications) has applied since January 1, 2023. The 2024 codes are scheduled for January 1, 2027.'),
        src: [S.scinfo, S.sc24],
        rows: [['Residential', n ? '2024 South Carolina Residential Code (scheduled)' : '2021 South Carolina Residential Code', n ? S.sc24 : S.scbcc]]
      };
    }
  });
  J.va = stateProfile({
    name: 'Virginia city or county', short: 'Virginia', st: 'VA',
    codes: function (d) {
      var t = d < '2024-01-18' ? 'old' : d < '2025-01-18' ? 'choice' : 'new';
      return {
        lead: 'Virginia’s Uniform Statewide Building Code applies statewide. ' + (t === 'new' ? 'Applications from January 18, 2025 fall under the 2021 edition, including the 2021 Virginia Residential Code.' : t === 'choice' ? 'The 2021 edition took effect January 18, 2024, and for one year applicants could choose the 2018 or 2021 edition, without mixing the two.' : 'Before January 18, 2024 the 2018 edition applied.'),
        src: [S.vadhcd, S.vausbc],
        rows: [['Residential', t === 'old' ? '2018 Virginia Residential Code' : t === 'choice' ? '2021 or 2018 Virginia Residential Code (applicant’s choice)' : '2021 Virginia Residential Code', S.vadhcd]]
      };
    }
  });
  function sp(o) { return stateProfile(o); }
  J.in = sp({ name: 'Indiana city or county', short: 'Indiana', st: 'IN', codes: function () { return {
    lead: 'Indiana’s residential code is set by the Fire Prevention and Building Safety Commission, and every local unit must require compliance with it. The current edition is the 2020 Indiana Residential Code, based on the 2018 IRC with Indiana amendments.',
    src: [S.in1, S.in2], rows: [['Residential', '2020 Indiana Residential Code (675 IAC 14-4.4), based on the 2018 IRC', S.in1]] }; } });
  J.oh = sp({ name: 'Ohio city or county', short: 'Ohio', st: 'OH', codes: function () { return {
    lead: 'Ohio’s Board of Building Standards sets one statewide residential code, the Residential Code of Ohio for One-, Two- and Three-Family Dwellings. The current edition, the 2019 RCO, is based on the 2018 IRC.',
    src: [S.oh1, S.oh2], rows: [['Residential', '2019 Residential Code of Ohio (based on the 2018 IRC)', S.oh1]] }; } });
  J.wa = sp({ name: 'Washington city or county', short: 'Washington', st: 'WA', codes: function (d) { var n = d >= '2024-03-15'; return {
    lead: 'Washington’s State Building Code Council adopts the residential code for every city and county. ' + (n ? 'The 2021 IRC with Washington amendments took effect statewide on March 15, 2024. Adoption of the 2024 IRC was proposed in 2026; its effective date isn’t verified here.' : 'Before March 15, 2024 the 2018 IRC with Washington amendments applied.'),
    src: n ? [S.wa1, S.wa2] : [S.wa1], rows: [['Residential', n ? '2021 IRC with Washington amendments (chapter 51-51 WAC)' : '2018 IRC with Washington amendments', S.wa1]] }; } });
  J.mi = sp({ name: 'Michigan city, township or county', short: 'Michigan', st: 'MI', codes: function () { return {
    lead: 'Michigan applies one residential code statewide. The state lists the 2015 Michigan Residential Code as current. A 2021 update was set for August 29, 2025, but a court order has kept the state from implementing it while litigation continues.',
    src: [S.mi1, S.mi2], rows: [['Residential', '2015 Michigan Residential Code', S.mi1], ['Blocked', '2021 Michigan Residential Code (held by court order)', S.mi2]] }; } });
  J.ut = sp({ name: 'Utah city or county', short: 'Utah', st: 'UT', codes: function () { return {
    lead: 'Utah writes its State Construction Code into statute. It adopts the 2021 edition of the International Residential Code with statewide amendments, and the version taking effect January 1, 2027 keeps the 2021 IRC.',
    src: [S.ut1], rows: [['Residential', '2021 IRC with Utah statewide amendments (Utah Code 15A-2-103, Title 15A ch. 3)', S.ut1]] }; } });
  J.wi = sp({ name: 'Wisconsin municipality or county', short: 'Wisconsin', st: 'WI', codes: function () { return {
    lead: 'Wisconsin uses its own Uniform Dwelling Code, not the IRC, for one- and two-family dwellings. It’s the statewide code for homes built since June 1, 1980 and is enforced in every municipality. Additions and alterations fall under it only where the municipality has adopted it for them.',
    src: [S.wi1, S.wi2], rows: [['Residential', 'Wisconsin Uniform Dwelling Code (chapters SPS 320 to 325)', S.wi1]] }; } });
  J.nj = sp({ name: 'New Jersey municipality', short: 'New Jersey', st: 'NJ', codes: function (d) { var n = d >= '2026-08-17'; return {
    lead: 'New Jersey’s Uniform Construction Code applies statewide, with the IRC as the one- and two-family dwelling subcode. ' + (n ? 'The 2024 editions, including the 2024 IRC New Jersey edition, were adopted as of August 17, 2026.' : 'From September 6, 2022 the subcode was the 2021 IRC; the 2024 edition was adopted August 17, 2026.') + ' New Jersey allows a grace period when subcodes change, so ask which edition the office will review under.',
    src: [n ? S.nj1 : S.nj2, S.nj3], rows: [['Residential', n ? '2024 IRC, New Jersey edition (N.J.A.C. 5:23-3.21)' : '2021 IRC (IRC/2021)', n ? S.nj1 : S.nj2]] }; } });
  J.la = sp({ name: 'Louisiana parish or municipality', short: 'Louisiana', st: 'LA', codes: function () { return {
    lead: 'The Louisiana State Uniform Construction Code applies statewide. For homes it adopts the 2021 IRC, without its administrative and electrical parts. Enforcement is mandatory for new construction, reconstruction, additions to IRC-built homes and extensive alterations.',
    src: [S.la1, S.la2], rows: [['Residential', '2021 IRC with Louisiana amendments (LAC 17:I.107)', S.la1]] }; } });
  J.ny = sp({ name: 'New York city, town or village', short: 'New York', st: 'NY', codes: function (d) { var t = d < '2025-10-01' ? 'old' : d < '2025-12-31' ? 'choice' : 'new'; return {
    lead: 'New York State’s Uniform Code sets the residential code. ' + (t === 'new' ? 'The 2025 Residential Code of New York State took effect December 31, 2025.' : t === 'choice' ? 'From October 1 to December 30, 2025, applicants could choose the 2020 or 2025 Uniform Code.' : 'Before October 1, 2025 the 2020 Residential Code of New York State applied.'),
    src: [S.ny1, S.ny2], rows: [['Residential', t === 'new' ? '2025 Residential Code of New York State' : t === 'choice' ? '2020 or 2025 Residential Code of New York State (applicant’s choice)' : '2020 Residential Code of New York State', S.ny1]] }; } });
  J.or = sp({ name: 'Oregon city or county', short: 'Oregon', st: 'OR', codes: function (d) { var t = d < '2023-10-01' ? 'old' : d < '2026-10-01' ? 'mid' : 'new'; return {
    lead: 'Oregon’s Residential Specialty Code applies statewide. ' + (t === 'new' ? 'The 2026 ORSC, based on the 2024 IRC, took effect October 1, 2026. The 2023 edition came with a six-month phase-in; whether this one has one isn’t verified here, so ask the office.' : t === 'mid' ? 'The 2023 ORSC, based on the 2021 IRC, took effect October 1, 2023, with a phase-in through March 31, 2024. The 2026 ORSC took effect October 1, 2026.' : 'Before October 1, 2023 the 2021 ORSC applied.'),
    src: t === 'new' ? [S.or1] : [S.or2, S.or1], rows: [['Residential', t === 'new' ? '2026 Oregon Residential Specialty Code (based on the 2024 IRC)' : t === 'mid' ? '2023 Oregon Residential Specialty Code (based on the 2021 IRC)' : '2021 Oregon Residential Specialty Code', t === 'new' ? S.or1 : S.or2]] }; } });
  J.ky = sp({ name: 'Kentucky city or county', short: 'Kentucky', st: 'KY', codes: function () { return {
    lead: 'The Kentucky Residential Code is a statewide minimum and maximum code: no local government may adopt or enforce a different code for one- and two-family homes and townhouses. It’s the 2018 Kentucky Residential Code, based on the 2015 IRC.',
    src: [S.ky1, S.ky2], rows: [['Residential', '2018 Kentucky Residential Code (based on the 2015 IRC)', S.ky1]] }; } });
  J.pa = sp({ name: 'Pennsylvania municipality', short: 'Pennsylvania', st: 'PA', codes: function () { return {
    lead: 'Pennsylvania’s Uniform Construction Code applies statewide. Its move from the 2018 to the 2021 I-Codes was planned for July 13, 2025 and postponed. The final statewide date isn’t verified here, and Philadelphia requires the 2021 codes for new applications from July 1, 2026. Confirm the edition with the municipality.',
    src: [S.pa1, S.pa2, S.pa3], rows: [] }; } });
  J.mn = sp({ name: 'Minnesota city, township or county', short: 'Minnesota', st: 'MN', codes: function () { return {
    lead: 'The Minnesota State Building Code is the minimum construction standard throughout Minnesota. Its residential part is the 2020 Minnesota Residential Code (Minnesota Rules ch. 1309), based on the 2018 IRC, effective March 31, 2020. A review of the 2024 model codes is under way.',
    src: [S.mn1, S.mn2], rows: [['Residential', '2020 Minnesota Residential Code (based on the 2018 IRC)', S.mn2]] }; } });
  J.ma = sp({ name: 'Massachusetts city or town', short: 'Massachusetts', st: 'MA', codes: function (d) { var t = d < '2024-10-11' ? 'old' : d <= '2025-06-30' ? 'choice' : 'new'; return {
    lead: '780 CMR, the Massachusetts State Building Code, applies statewide. ' + (t === 'new' ? 'The 10th Edition, whose residential volume is based on the 2021 IRC, is the only code in effect after June 30, 2025.' : t === 'choice' ? 'The 10th Edition took effect October 11, 2024; through June 30, 2025 applicants could use the 9th or 10th Edition.' : 'Before October 11, 2024 the 9th Edition applied.') + ' Energy rules depend on whether the town has adopted the stretch or specialized energy code, so check that locally.',
    src: [S.ma1, S.ma2], rows: [['Residential', t === 'old' ? '780 CMR 9th Edition, residential volume' : t === 'choice' ? '780 CMR 9th or 10th Edition (applicant’s choice)' : '780 CMR 51.00, Massachusetts Residential Code, 10th Edition (based on the 2021 IRC)', S.ma1]] }; } });
  J.nm = sp({ name: 'New Mexico city or county', short: 'New Mexico', st: 'NM', codes: function () { return {
    lead: 'New Mexico’s Construction Industries Division sets the residential code statewide. The 2021 New Mexico Residential Building Code, based on the 2021 IRC, took effect July 14, 2023.',
    src: [S.nm1], rows: [['Residential', '2021 New Mexico Residential Building Code (14.7.3 NMAC)', S.nm1]] }; } });
  J.me = sp({ name: 'Maine town or city', short: 'Maine', st: 'ME', codes: function () { return {
    lead: 'The Maine Uniform Building and Energy Code applies to every town, and no municipality may enforce a different building code. Since April 7, 2025 its residential code is the 2021 IRC with Maine amendments. Towns of 4,000 or more must enforce it; smaller towns may choose whether to.',
    src: [S.me1, S.me2], rows: [['Residential', '2021 IRC with Maine amendments (MUBEC Chapter 5)', S.me1]] }; } });
  J.nh = sp({ name: 'New Hampshire town or city', short: 'New Hampshire', st: 'NH', codes: function () { return {
    lead: 'New Hampshire’s state building code applies to every municipality and sets the minimum for all buildings; towns may only add stricter local rules. Its residential code is the 2021 IRC with New Hampshire amendments, and the energy code remains the 2018 IECC.',
    src: [S.nh1, S.nh2], rows: [['Residential', '2021 IRC with New Hampshire amendments', S.nh1], ['Energy', '2018 IECC with New Hampshire amendments', S.nh2]] }; } });
  J.ct = sp({ name: 'Connecticut town or city', short: 'Connecticut', st: 'CT', codes: function (d) { var n = d >= '2022-10-01'; return {
    lead: 'Connecticut’s State Building Code applies statewide and can’t be amended locally. ' + (n ? 'The 2022 Connecticut State Building Code, based on the 2021 I-Codes including the 2021 IRC, applies to permit applications filed from October 1, 2022.' : 'From October 1, 2018 to September 30, 2022 the 2018 State Building Code applied.'),
    src: [S.ct1], rows: [['Residential', n ? '2021 IRC portion of the 2022 Connecticut State Building Code' : '2018 Connecticut State Building Code (2015 IRC)', S.ct1]] }; } });
  J.ri = sp({ name: 'Rhode Island city or town', short: 'Rhode Island', st: 'RI', codes: function (d) { var n = d >= '2025-12-01'; return {
    lead: 'Rhode Island’s State Building Code applies statewide. ' + (n ? 'Since December 1, 2025 the One and Two Family Dwelling Code (SBC-2) is the 2021 IRC with Rhode Island amendments. A 2026 bill would move to the 2024 IRC; whether it passed isn’t verified here.' : 'Before December 1, 2025 SBC-2 was based on the 2018 IRC.'),
    src: [S.ri1, S.ri2], rows: [['Residential', n ? 'SBC-2, Rhode Island One & Two Family Dwelling Code (2021 IRC)' : 'SBC-2 (2018 IRC)', S.ri2]] }; } });
  J.mt = sp({ name: 'Montana city or county', short: 'Montana', st: 'MT', codes: function () { return {
    lead: 'Montana’s Department of Labor and Industry adopts the state building code, and cities and counties certified to enforce it use that code. The current residential code is the 2021 IRC with Montana amendments, effective June 11, 2022. A 2026 update was proposed; its effective date isn’t verified here.',
    src: [S.mt1, S.mt2], rows: [['Residential', '2021 IRC with Montana amendments (ARM 24.301.154)', S.mt1]] }; } });
  J.id = sp({ name: 'Idaho city or county', short: 'Idaho', st: 'ID', codes: function () { return {
    lead: 'Idaho sets the residential code by statute. Local governments that issue building permits must adopt the Idaho Residential Code, based on the 2018 IRC (parts I–III and IX), with limited local amendments allowed only after a good-cause finding. Energy is the 2018 Idaho Energy Conservation Code.',
    src: [S.id1, S.id2], rows: [['Residential', 'Idaho Residential Code (2018 IRC, parts I–III and IX)', S.id2], ['Energy', '2018 Idaho Energy Conservation Code', S.id1]] }; } });
  J.ar = sp({ name: 'Arkansas city or county', short: 'Arkansas', st: 'AR', codes: function () { return {
    lead: 'Arkansas’s building codes are part of the Arkansas Fire Prevention Code, and every county and municipality may only adopt and enforce that code. Volume III, the residential code, is based on the 2021 IRC and took effect January 1, 2023.',
    src: [S.ar1, S.ar2], rows: [['Residential', '2021 Arkansas Fire Prevention Code, Volume III (based on the 2021 IRC)', S.ar1]] }; } });
  J.md = sp({ name: 'Maryland county or city', short: 'Maryland', st: 'MD', codes: function () { return {
    lead: 'The Maryland Building Performance Standards require every local jurisdiction to adopt the same editions of the IBC, IRC and IECC. The state adopted the 2021 editions on May 29, 2023, and local jurisdictions had 12 months to enforce them. Local amendments are allowed within limits, so check the county’s or city’s amendments.',
    src: [S.md1, S.md2, S.md3], rows: [['Residential', '2021 IRC as modified by Maryland, plus local amendments', S.md1]] }; } });
  J.dc = sp({ name: 'District of Columbia', short: 'District of Columbia', st: 'DC', codes: function () { return {
    lead: 'The District has one permit office and one set of construction codes. The 2017 DC Residential Code, based on the 2015 IRC with DC amendments, has been in effect since May 29, 2020. The Department of Buildings is moving to newer ICC codes; no effective date is verified here.',
    src: [S.dc1, S.dc2], rows: [['Residential', '2017 District of Columbia Residential Code (2015 IRC with DC amendments)', S.dc1]] }; } });
  J.tn = sp({ name: 'Tennessee city or county', short: 'Tennessee', st: 'TN', codes: function () { return {
    lead: 'Tennessee’s state residential code is the 2018 IRC, but it doesn’t apply everywhere. Cities and counties can enforce their own adopted code or opt out of state residential standards entirely. Ask the permit office which code, if any, applies here.',
    src: [S.tn1, S.tn2], rows: [] }; } });
  J.wv = sp({ name: 'West Virginia city or county', short: 'West Virginia', st: 'WV', codes: function () { return {
    lead: 'West Virginia’s State Building Code applies only in counties and municipalities that adopt it, and those that enforce a building code use it. The edition isn’t verified here, so ask the permit office whether it enforces one.',
    src: [S.wv1], rows: [] }; } });
  J.us = {
    name: 'Other U.S. authority', short: 'United States', state: '', check: false,
    codes: function () {
      return { lead: 'This authority’s codes aren’t verified yet. Golden Permit only shows a rule after checking it against the adopted text, so this brief stays short until then.', rows: [] };
    },
    local: function () { return []; }, rules: function () { return []; },
    zoning: null, process: function () { return []; }
  };
  var ORDER = ['ca', 'sj', 'btv', 'fw', 'dal', 'mck'];
  var VERIFIED = [['San Jose', 'CA', 'sj'], ['Burlington', 'VT', 'btv'], ['Fort Worth', 'TX', 'fw'], ['Dallas', 'TX', 'dal'], ['McKinney', 'TX', 'mck']];
  var STATEP = { CA: 'ca', VT: 'vt', TX: 'tx', PA: 'pa', TN: 'tn', WV: 'wv', MN: 'mn', MA: 'ma', NM: 'nm', ME: 'me', NH: 'nh', CT: 'ct', RI: 'ri', MT: 'mt', ID: 'id', AR: 'ar', MD: 'md', DC: 'dc', FL: 'fl', NC: 'nc', GA: 'ga', SC: 'sc', VA: 'va', IN: 'in', OH: 'oh', WA: 'wa', MI: 'mi', UT: 'ut', WI: 'wi', NJ: 'nj', LA: 'la', NY: 'ny', OR: 'or', KY: 'ky' };
  var EXCLUDE = { 'Manhattan borough|NY': 1, 'Brooklyn borough|NY': 1, 'Queens borough|NY': 1, 'Bronx borough|NY': 1, 'Staten Island borough|NY': 1 };
  function profileFor(st, n) { return n && EXCLUDE[n + '|' + st] ? 'us' : STATEP[st] || 'us'; }
  function jdOf(b) {
    var base = J[b.j] || J.ca;
    if (!b.place) return base;
    var o = {}; for (var k in base) o[k] = base[k];
    o.name = o.short = b.place.n + ', ' + b.place.s; o.place = b.place;
    if (b.place.s !== 'CA') o.state = b.place.s;
    return o;
  }

  /* ---------- storage ---------- */
  function load() { try { var v = JSON.parse(localStorage.getItem(KEY) || 'null'); return v && typeof v === 'object' ? v : null; } catch (e) { return null; } }
  function save(b) { try { localStorage.setItem(KEY, JSON.stringify(b)); } catch (e) {} }
  function clear() { try { localStorage.removeItem(KEY); } catch (e) {} }

  function today() { var d = new Date(); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  function fmtDate(iso) {
    if (!iso) return '';
    var p = iso.split('-'); var d = new Date(+p[0], +p[1] - 1, +p[2]);
    return d.toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });
  }
  function num(v) { var n = parseFloat(String(v == null ? '' : v).replace(/[^0-9.]/g, '')); return isFinite(n) && n > 0 ? n : null; }
  function ft(n) { var f = Math.floor(n), i = Math.round((n - f) * 12); if (i === 12) { f++; i = 0; } return f + '′-' + i + '″'; }

  /* ---------- hooks the plan check calls ---------- */
  window.__gpBriefGet = function () { var b = load(); return b && b.on !== false ? b : null; };
  window.__gpBriefEd = function () {
    var b = window.__gpBriefGet(); if (!b || jdOf(b).state !== 'CA') return null;
    var e = caEdition(b.date); return e && e.y ? { y: e.y, date: b.date, dateTxt: fmtDate(b.date) } : null;
  };
  window.__gpBriefSetbacks = function () {
    var b = window.__gpBriefGet(); if (!b || !b.z) return null;
    var o = { front: num(b.z.front), side: num(b.z.side), rear: num(b.z.rear), district: (b.z.district || '').trim(), kind: b.kind, ca: jdOf(b).state === 'CA' };
    return o.front || o.side || o.rear ? o : null;
  };
  window.__gpBriefApp = function () {
    var b = window.__gpBriefGet(); if (!b) return null;
    var j = b.place ? b.place.n + ', ' + b.place.s : b.j === 'sj' ? 'City of San José, CA' : b.j === 'ca' ? 'California' : J[b.j] && J[b.j].check === false && /,/.test(J[b.j].short) ? J[b.j].short : null;
    return j ? { jurisdiction: j, kind: b.kind || null } : null;
  };
  /* the app's permitting-authority field: one entry per permit office */
  function optValue(o) { return o.place ? o.place.n + ', ' + o.place.s : o.key === 'ca' ? 'California' : o.key === 'sj' ? 'City of San José, CA' : J[o.key].short; }
  function shownAs(v) { return v === 'California' ? '' : v || ''; }
  window.__gpAuthLabel = function (v) {
    if (v === 'California') return 'No permit office chosen · California code';
    if (/, CA$/.test(v || '')) return v;
    if (/, FL$/.test(v || '')) return v + ' · Florida code checks (draft rules)';
    return v + ' · general checks only, state code not supported yet';
  };
  window.__gpAuthInput = function (host, value, onPick) {
    host.__gpPick = onPick;
    if (host.__gpIn) { if (document.activeElement !== host.__gpIn) host.__gpIn.value = shownAs(value); host.__gpVal = value; return; }
    addCss(); host.__gpVal = value;
    var uid = 'gpa' + Math.random().toString(36).slice(2, 8);
    var input = el('input', { type: 'text', role: 'combobox', 'aria-expanded': 'false', 'aria-controls': uid, 'aria-autocomplete': 'list', 'aria-label': 'Permitting authority', autocomplete: 'off', value: shownAs(value), placeholder: 'Choose a permit office', class: 'gp-auth-in' });
    var list = el('ul', { id: uid, class: 'gpb-list', role: 'listbox', hidden: true });
    var opts = [], act = -1;
    function pick(o) { var v = optValue(o); host.__gpVal = v; input.value = shownAs(v); hide(); input.blur(); host.__gpPick && host.__gpPick(v); }
    function show() {
      var q = input.value === shownAs(host.__gpVal) ? '' : input.value;
      act = -1; opts = fillList(list, search(q), uid + 'o', pick);
      if (q && ALL && !opts.length) list.appendChild(el('li', { class: 'gpb-empty', text: 'No U.S. permit office by that name. The county may issue this city’s permits, so try the county, or add the state, like “Springfield IL”.' }));
      if (!ALL) list.appendChild(el('li', { class: 'gpb-empty', text: 'Loading all 20,079 permit offices…' }));
      list.hidden = false; input.setAttribute('aria-expanded', 'true');
    }
    function hide() { list.hidden = true; input.setAttribute('aria-expanded', 'false'); input.removeAttribute('aria-activedescendant'); }
    function mark(i) {
      act = i; [].forEach.call(list.querySelectorAll('[role=option]'), function (li, k) { li.setAttribute('aria-selected', k === i ? 'true' : 'false'); });
      if (i >= 0) { input.setAttribute('aria-activedescendant', uid + 'o' + i); var li = document.getElementById(uid + 'o' + i); if (li) li.scrollIntoView({ block: 'nearest' }); }
    }
    input.addEventListener('focus', function () { input.select(); var p = loadAll(); show(); if (p && !ALL) p.then(function () { if (document.activeElement === input) show(); }); });
    input.addEventListener('input', function () { var p = loadAll(); show(); if (p && !ALL) p.then(function () { if (document.activeElement === input) show(); }); });
    input.addEventListener('blur', function () { setTimeout(function () { hide(); input.value = shownAs(host.__gpVal); }, 120); });
    input.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown') { e.preventDefault(); if (list.hidden) show(); mark(Math.min(act + 1, opts.length - 1)); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); mark(Math.max(act - 1, 0)); }
      else if (e.key === 'Enter') { e.preventDefault(); if (opts[act >= 0 ? act : 0]) pick(opts[act >= 0 ? act : 0]); }
      else if (e.key === 'Escape' && !list.hidden) { e.stopPropagation(); hide(); input.value = shownAs(host.__gpVal); }
    });
    list.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); });
    host.__gpIn = input; host.classList.add('gpb-combo'); host.appendChild(input); host.appendChild(list);
  };
  var TRANS = {
    CA: [['2026-01-01', 'the 2025 California codes', [S.bsc2501]]],
    FL: [['2026-12-31', 'the Florida Building Code, 9th Edition (2026)', [S.fl9]]],
    GA: [['2026-01-01', 'the 2024 IRC with Georgia amendments', [S.ga26]]],
    SC: [['2027-01-01', 'the 2024 South Carolina codes (scheduled)', [S.sc24]]],
    VA: [['2025-01-18', 'the 2021 Virginia codes, with no choice of the 2018 edition', [S.vausbc]]]
  };
  function nextChange(b, jd) {
    var st = jd.state, list = TRANS[st] || [];
    for (var i = 0; i < list.length; i++) {
      var t = list[i], days = Math.round((new Date(t[0] + 'T00:00:00') - new Date(b.date + 'T00:00:00')) / 864e5);
      if (days > 0 && days <= 90) return { date: t[0], days: days, what: t[1], src: t[2] };
    }
    return null;
  }
  function coverage(b, jd) {
    if (!b.place) return b.j === 'ca' ? ['State code + plan check', 'California’s statewide code is verified, and Golden Permit checks plans against it.'] : ['Verified', 'Every line in this brief was checked against the adopted text.'];
    var p = profileFor(b.place.s, b.place.n);
    if (p === 'ca') return ['State code + plan check', 'California’s statewide code is verified, and Golden Permit checks plans against it. Local amendments aren’t verified.'];
    if (p === 'us') return ['Not verified yet', 'This permit office’s codes haven’t been checked yet, so the brief only shows what’s confirmed.'];
    if (/^(vt|tx|pa|tn|wv)$/.test(p)) return ['State rules only', 'Only statewide rules are verified. The local edition still needs confirming.'];
    return ['State code verified', 'The statewide code edition is verified. Local amendments aren’t verified.'];
  }
  window.__gpBriefFacts = function () {
    var b = window.__gpBriefGet(); if (!b) return [];
    var jd = jdOf(b), out = [], e = window.__gpBriefEd();
    if (b.date) out.push(['Application date', fmtDate(b.date) + ' (project brief)']);
    if (e) out.push(['Code edition', e.y + ' California codes, by application date']);
    var z = b.z || {}, sb = [['F', num(z.front)], ['S', num(z.side)], ['R', num(z.rear)]].filter(function (x) { return x[1]; });
    if (z.district || sb.length) out.push(['Zoning (entered)', (z.district || '') + (sb.length ? (z.district ? ', ' : '') + 'setbacks ' + sb.map(function (x) { return x[0] + ' ' + x[1] + ' ft'; }).join(' / ') : '')]);
    if (b.place) out.push(['Brief authority', jd.short]);
    return out;
  };
  window.__gpBriefTag = function () {
    var b = window.__gpBriefGet(); if (!b) return '';
    var e = window.__gpBriefEd();
    return ' · Brief' + (b.addr ? ': ' + b.addr : '') + (e ? ', ' + e.y + ' codes' : '');
  };

  /* ---------- UI ---------- */
  var css = [
    '.gpb{position:fixed;inset:0;z-index:2000;background:var(--bg,#f6f3ec);color:var(--ink,#14130f);overflow:auto;font-family:var(--font,system-ui,sans-serif)}',
    '.gpb[hidden]{display:none}',
    '.gpb-top{position:sticky;top:0;z-index:2;display:flex;align-items:center;justify-content:space-between;gap:12px;padding:14px 28px;background:var(--bg,#f6f3ec);border-bottom:1px solid var(--line,#e6e0d3)}',
    '.gpb-top h1{font-size:17px;font-weight:600;margin:0;letter-spacing:-.01em}',
    '.gpb-top p{margin:2px 0 0;font-size:13px;color:#5d584c}',
    '.gpb-wrap{display:grid;grid-template-columns:340px minmax(0,1fr);gap:28px;max-width:1240px;margin:0 auto;padding:28px}',
    '@media (max-width:900px){.gpb-wrap{grid-template-columns:minmax(0,1fr);padding:18px}.gpb-top{padding:12px 18px;flex-wrap:wrap}}',
    '.gpb-form{display:flex;flex-direction:column;gap:16px;align-self:start;position:sticky;top:84px;min-width:0}',
    '@media (max-width:900px){.gpb-form{position:static}}',
    '.gpb-form label{display:flex;flex-direction:column;gap:6px;font-size:13px;font-weight:600}',
    '.gpb-form label small{font-weight:400;color:#5d584c;font-size:12px;line-height:1.4}',
    '.gpb-form input,.gpb-form select{width:100%;min-width:0;box-sizing:border-box;font:inherit;font-size:14px;font-weight:400;padding:9px 11px;border:1px solid var(--line-strong,#d1c9b7);border-radius:8px;background:var(--surface,#fff);color:var(--ink,#14130f)}',
    '.gpb-form input:focus-visible,.gpb-form select:focus-visible,.gpb button:focus-visible,.gpb a:focus-visible,.gpb summary:focus-visible{outline:2px solid var(--gold-deep,#8a6410);outline-offset:2px}',
    '.gpb-z{border:1px solid var(--line,#e6e0d3);border-radius:10px;background:var(--surface,#fff);padding:12px 14px}',
    '.gpb-z summary{cursor:pointer;font-size:13px;font-weight:600}',
    '.gpb-z p{font-size:12px;color:#5d584c;margin:8px 0 10px;line-height:1.45}',
    '.gpb-z .g{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:10px}',
    '.gpb-z .g label:first-child{grid-column:1/-1}',
    '.gpb-pick{display:flex;flex-direction:column;gap:6px;font-size:13px;font-weight:600}',
    '.gpb-pick small{font-weight:400;color:#5d584c;font-size:12px;line-height:1.4}',
    '.gpb-combo{position:relative}',
    '.gp-auth{display:block;width:100%}',
    '.gp-auth-in{box-sizing:border-box;width:100%;min-width:0;height:34px;padding:0 10px;font:inherit;font-size:13px;color:var(--ink,#14130f);background:var(--surface-2,#fff);border:1px solid var(--line-strong,#d1c9b7);border-radius:9px;text-overflow:ellipsis}',
    '.gp-auth-in:focus-visible{outline:2px solid var(--gold-deep,#8a6410);outline-offset:2px}',
    '.gp-auth .gpb-list{min-width:300px}',
    '.gpb-list{position:absolute;left:0;right:0;top:calc(100% + 4px);z-index:5;margin:0;padding:4px;list-style:none;background:var(--surface,#fff);border:1px solid var(--line-strong,#d1c9b7);border-radius:10px;box-shadow:0 8px 24px rgba(20,19,15,.12);max-height:320px;overflow:auto}',
    '.gpb-list li{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:8px 10px;border-radius:7px;font-size:14px;font-weight:400;cursor:pointer}',
    '.gpb-list li[aria-selected=true],.gpb-list li:hover{background:var(--gold-soft,#fbf3da)}',
    '.gpb-list li.gpb-empty{cursor:default;color:#5d584c;font-size:13px}',
    '.gpb-list li.gpb-head{display:block;cursor:default;padding:10px 10px 4px;font-size:12px;font-weight:600;color:#5d584c;position:sticky;top:-4px;background:var(--surface,#fff)}',
    '.gpb-list li.gpb-head:hover{background:var(--surface,#fff)}',
    '.gpb-list li.gpb-empty:hover{background:none}',
    '.gpb-tag{flex:none;font-size:11px;font-weight:600;color:#56657a;background:#eef1f5;border-radius:6px;padding:2px 6px}',
    '.gpb-tag.ok{color:#6b4e0c;background:var(--gold-soft,#fbf3da)}',
    '.gpb-cov{display:flex;align-items:baseline;gap:10px;margin:14px 0 4px;font-size:13px;color:#4a463c;line-height:1.45}',
    '.gpb-warn{margin:14px 0 2px;border:1px solid #f2c3bb;background:#fcece9;border-radius:10px;padding:12px 14px}',
    '.gpb-warn b{display:block;font-size:13px;color:#9b2a19;margin-bottom:4px}',
    '.gpb-warn p{display:inline;font-size:14px}',
    '.gpb-status{font-size:12px;color:#5d584c;line-height:1.45;margin:0}',
    '.gpb-row{display:flex;gap:8px;flex-wrap:wrap}',
    '.gpb-sheet{background:var(--surface,#fff);border:1px solid var(--line,#e6e0d3);border-radius:14px;padding:34px 38px;max-width:820px}',
    '@media (max-width:600px){.gpb-sheet{padding:22px 18px}}',
    '.gpb-sheet header{border-bottom:2px solid var(--ink,#14130f);padding-bottom:14px;margin-bottom:8px}',
    '.gpb-sheet .k{font-size:12px;font-weight:600;color:var(--gold-deep,#8a6410);margin:0 0 6px}',
    '.gpb-sheet h2{font-family:var(--serif,Georgia,serif);font-weight:400;font-size:34px;line-height:1.1;margin:0}',
    '.gpb-sheet .meta{margin:8px 0 0;font-size:14px;color:#4a463c}',
    '.gpb-sheet section{padding:18px 0;border-bottom:1px solid var(--line,#e6e0d3)}',
    '.gpb-sheet section:last-of-type{border-bottom:0}',
    '.gpb-sheet h3{font-size:15px;font-weight:600;margin:0 0 10px}',
    '.gpb-sheet p,.gpb-sheet li{font-size:14px;line-height:1.55;margin:0}',
    '.gpb-sheet ul{margin:0;padding-left:18px;display:flex;flex-direction:column;gap:8px}',
    '.gpb-sheet table{width:100%;border-collapse:collapse;font-size:14px;margin-top:10px}',
    '.gpb-sheet th{text-align:left;font-size:12px;font-weight:600;color:#5d584c;padding:6px 8px 6px 0;border-bottom:1px solid var(--line,#e6e0d3)}',
    '.gpb-sheet td{vertical-align:top;padding:9px 8px 9px 0;border-bottom:1px solid var(--line,#e6e0d3);line-height:1.45}',
    '.gpb-sheet td:first-child{width:34%;color:#4a463c}',
    '.gpb-src{font-size:12px;color:#5d584c}',
    '.gpb-src a,.gpb-sheet a{color:var(--gold-deep,#8a6410);text-decoration:underline;text-underline-offset:2px}',
    '.gpb-lead{background:var(--gold-soft,#fbf3da);border:1px solid var(--gold-line,#ebd28a);border-radius:10px;padding:12px 14px}',
    '.gpb-yours{display:inline-block;font-size:11px;font-weight:600;color:#56657a;background:#eef1f5;border-radius:6px;padding:1px 6px;margin-left:6px;vertical-align:1px}',
    '.gpb-none{color:#5d584c}',
    '.gpb-check{background:#f7f5ef;border-radius:10px;padding:14px 16px;margin-top:4px}',
    '.gpb-check p+p{margin-top:8px}',
    '.gpb-foot{font-size:12px;color:#5d584c;line-height:1.5;margin-top:14px}',
    '.side-brief{display:block;width:100%;box-sizing:border-box;margin:8px 0 4px;text-align:center;background:var(--surface,#fff);border:1px solid var(--line-strong,#d1c9b7);border-radius:10px;padding:9px 12px;font:inherit;font-size:14px;font-weight:600;color:var(--ink,#14130f);cursor:pointer}',
    '.side-brief:hover{background:var(--gold-soft,#fbf3da)}',
    '.hero-brief{margin-top:10px;background:none;border:0;padding:0;font:inherit;font-size:14px;color:var(--gold-deep,#8a6410);text-decoration:underline;text-underline-offset:3px;cursor:pointer}',
    '.briefband{width:100%;max-width:1280px;margin:0 auto;padding:56px 28px 16px;box-sizing:border-box;display:grid;grid-template-columns:minmax(0,1.05fr) minmax(0,1fr);gap:56px;align-items:center}',
    '@media (max-width:900px){.briefband{grid-template-columns:minmax(0,1fr);gap:28px;padding:40px 16px 8px}}',
    '.bb-k{display:block;font-size:13px;font-weight:600;color:var(--gold-deep,#8a6410);margin-bottom:10px}',
    '.bb-copy h2{letter-spacing:-.035em;margin:0 0 12px;font-size:28px;font-weight:600;line-height:1.15}',
    '.bb-copy p{margin:0 0 20px;font-size:16px;line-height:1.6;color:#4a463c;max-width:56ch}',
    '.bb-card{position:relative;background:var(--surface,#fff);border:1px solid var(--line,#e6e0d3);border-left:4px solid var(--gold,#e9b824);border-radius:12px;padding:22px 24px;box-shadow:0 1px 0 rgba(20,19,15,.04)}',
    '.bb-ex{position:absolute;top:14px;right:16px;font-size:11px;font-weight:600;color:#56657a;background:#eef1f5;border-radius:6px;padding:2px 7px}',
    '.bb-addr{display:block;font-family:var(--serif,Georgia,serif);font-weight:400;font-size:24px;line-height:1.2;margin:0 64px 14px 0}',
    '.bb-card dl{display:grid;grid-template-columns:130px minmax(0,1fr);gap:8px 14px;margin:0 0 14px;font-size:14px;line-height:1.5}',
    '.bb-card dt{color:#5d584c}',
    '.bb-card dd{margin:0;color:var(--ink,#14130f)}',
    '.bb-src{font-size:12px;color:#5d584c}',
    '@media print{body.gpb-print #root{display:none!important}body.gpb-print .gpb{position:static;overflow:visible;background:#fff}body.gpb-print .gpb-top,body.gpb-print .gpb-form{display:none!important}body.gpb-print .gpb-wrap{display:block;padding:0;max-width:none}body.gpb-print .gpb-sheet{border:0;padding:0;max-width:none}body.gpb-print .gpb-check .gpb-row{display:none}}'
  ].join('\n');

  var root, lastFocus;
  function el(tag, attrs, kids) {
    var e = document.createElement(tag);
    if (attrs) for (var k in attrs) {
      if (k === 'text') e.textContent = attrs[k];
      else if (k === 'on') for (var ev in attrs.on) e.addEventListener(ev, attrs.on[ev]);
      else if (attrs[k] != null && attrs[k] !== false) e.setAttribute(k, attrs[k] === true ? '' : attrs[k]);
    }
    (kids || []).forEach(function (c) { if (c != null) e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return e;
  }
  function srcLinks(list) {
    if (!list || !list.length) return null;
    var span = el('span', { class: 'gpb-src' }, ['Source: ']);
    list.forEach(function (s, i) {
      if (i) span.appendChild(document.createTextNode('; '));
      span.appendChild(el('a', { href: s.u, target: '_blank', rel: 'noopener noreferrer', text: s.t }));
    });
    return span;
  }

  function state() {
    var b = load() || {};
    return {
      addr: b.addr || '', j: J[b.j] ? b.j : 'ca', place: b.place && b.place.n ? b.place : null, kind: b.kind || 'new', date: b.date || today(),
      z: b.z || { district: '', front: '', side: '', rear: '', height: '', cover: '' }, on: b.on !== false
    };
  }

  function addCss() {
    if (document.getElementById('gpb-css')) return;
    var st = document.createElement('style'); st.id = 'gpb-css'; st.textContent = css; document.head.appendChild(st);
  }
  addCss();
  function build() {
    if (root) return;
    addCss();
    root = el('div', { class: 'gpb', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'gpb-title', hidden: true });
    document.body.appendChild(root);
    root.addEventListener('keydown', function (e) { if (e.key === 'Escape') close(); });
  }

  function render(focusId) {
    var b = state(), jd = jdOf(b);
    root.innerHTML = '';
    var top = el('div', { class: 'gpb-top' }, [
      el('div', null, [el('h1', { id: 'gpb-title', text: 'Project brief' }), el('p', { text: 'What governs this project, with a source for every line. Free.' })]),
      el('div', { class: 'gpb-row' }, [
        el('button', { class: 'btn btn-ghost btn-sm', type: 'button', id: 'gpb-dl', on: { click: download }, text: 'Download brief' }),
        el('button', { class: 'btn btn-primary btn-sm', type: 'button', on: { click: close }, text: 'Back to the app' })
      ])
    ]);

    function upd(field, sub) {
      return function (e) {
        var cur = state(); var v = e.target.value;
        if (sub) cur.z[sub] = v; else cur[field] = v;
        cur.on = true; save(cur); render(e.target.id);
      };
    }
    var form = el('form', { class: 'gpb-form', on: { submit: function (e) { e.preventDefault(); } } }, [
      el('label', { for: 'gpb-addr' }, ['Project address', el('input', { id: 'gpb-addr', type: 'text', value: b.addr, placeholder: '1420 Example Lane', autocomplete: 'off', on: { change: upd('addr') } }), el('small', { text: 'Printed on the brief. It isn’t looked up anywhere.' })]),
      authPicker(b, jd),
      (function () {
        var s = el('select', { id: 'gpb-kind', on: { change: upd('kind') } }, KINDS.map(function (k) { return el('option', { value: k[0], selected: k[0] === b.kind, text: k[1] }); }));
        return el('label', { for: 'gpb-kind' }, ['Project type', s]);
      })(),
      el('label', { for: 'gpb-date' }, ['Permit application date', el('input', { id: 'gpb-date', type: 'date', value: b.date, on: { change: upd('date') } }), el('small', { text: 'Planned or actual. In California this decides the code edition.' })]),
      el('details', { class: 'gpb-z', open: (b.z.district || b.z.front || b.z.side || b.z.rear) ? true : null }, [
        el('summary', { text: 'Zoning numbers (optional)' }),
        el('p', { text: 'Copy these from the zoning code for the lot’s district. The plan check compares setbacks labeled on a site plan against them.' }),
        el('div', { class: 'g' }, [
          el('label', { for: 'gpb-zd' }, ['Zoning district', el('input', { id: 'gpb-zd', type: 'text', value: b.z.district, placeholder: 'R-1-8', on: { change: upd('z', 'district') } })]),
          el('label', { for: 'gpb-zf' }, ['Front setback (ft)', el('input', { id: 'gpb-zf', type: 'text', inputmode: 'decimal', value: b.z.front, on: { change: upd('z', 'front') } })]),
          el('label', { for: 'gpb-zs' }, ['Side setback (ft)', el('input', { id: 'gpb-zs', type: 'text', inputmode: 'decimal', value: b.z.side, on: { change: upd('z', 'side') } })]),
          el('label', { for: 'gpb-zr' }, ['Rear setback (ft)', el('input', { id: 'gpb-zr', type: 'text', inputmode: 'decimal', value: b.z.rear, on: { change: upd('z', 'rear') } })]),
          el('label', { for: 'gpb-zh' }, ['Max height (ft)', el('input', { id: 'gpb-zh', type: 'text', inputmode: 'decimal', value: b.z.height, on: { change: upd('z', 'height') } })]),
          el('label', { for: 'gpb-zc' }, ['Max lot coverage (%)', el('input', { id: 'gpb-zc', type: 'text', inputmode: 'decimal', value: b.z.cover, on: { change: upd('z', 'cover') } })])
        ])
      ]),
      el('p', { class: 'gpb-status', role: 'status', text: b.on ? 'Saved in this browser. New plan checks use this brief.' : 'This brief is off. Plan checks ignore it.' }),
      el('div', { class: 'gpb-row' }, [
        b.on
          ? el('button', { class: 'btn btn-ghost btn-sm', type: 'button', on: { click: function () { var c = state(); c.on = false; save(c); render(); } }, text: 'Stop using this brief' })
          : el('button', { class: 'btn btn-ghost btn-sm', type: 'button', on: { click: function () { var c = state(); c.on = true; save(c); render(); } }, text: 'Use this brief' }),
        el('button', { class: 'btn btn-quiet btn-sm', type: 'button', on: { click: function () { clear(); render(); } }, text: 'Start over' })
      ])
    ]);

    root.appendChild(top);
    root.appendChild(el('div', { class: 'gpb-wrap' }, [form, sheet(b, jd)]));
    if (focusId) { var f = document.getElementById(focusId); if (f) f.focus(); }
  }

  /* ---------- authority picker: verified authorities + every Census permit office ---------- */
  var ALL = null, loading = null;
  function loadAll() {
    if (ALL || loading) return loading;
    var src = (document.querySelector('script[src*="brief.js"]') || {}).src || 'brief.js';
    loading = fetch(new URL('authorities.json', src)).then(function (r) { return r.json(); }).then(function (d) { ALL = d; return d; }).catch(function () { loading = null; return null; });
    return loading;
  }
  var STN = { AL: 'alabama', AK: 'alaska', AZ: 'arizona', AR: 'arkansas', CA: 'california', CO: 'colorado', CT: 'connecticut', DE: 'delaware', DC: 'district of columbia', FL: 'florida', GA: 'georgia', HI: 'hawaii', ID: 'idaho', IL: 'illinois', IN: 'indiana', IA: 'iowa', KS: 'kansas', KY: 'kentucky', LA: 'louisiana', ME: 'maine', MD: 'maryland', MA: 'massachusetts', MI: 'michigan', MN: 'minnesota', MS: 'mississippi', MO: 'missouri', MT: 'montana', NE: 'nebraska', NV: 'nevada', NH: 'new hampshire', NJ: 'new jersey', NM: 'new mexico', NY: 'new york', NC: 'north carolina', ND: 'north dakota', OH: 'ohio', OK: 'oklahoma', OR: 'oregon', PA: 'pennsylvania', RI: 'rhode island', SC: 'south carolina', SD: 'south dakota', TN: 'tennessee', TX: 'texas', UT: 'utah', VT: 'vermont', VA: 'virginia', WA: 'washington', WV: 'west virginia', WI: 'wisconsin', WY: 'wyoming' };
  function norm(x) { return String(x || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/^(city|town|village|township|borough) of /, '').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim(); }
  function search(q) {
    var out = [], n = norm(q), st = null;
    var m = n.match(/^(.*?)\s+([a-z]{2})$/);
    if (m && STN[m[2].toUpperCase()]) { st = m[2].toUpperCase(); n = m[1]; }
    else for (var k in STN) { var full = ' ' + STN[k]; if (n.length > full.length && n.slice(-full.length) === full) { st = k; n = n.slice(0, -full.length).trim(); break; } }
    if (!st && n.length === 2 && STN[n.toUpperCase()]) { st = n.toUpperCase(); n = ''; }
    else if (!st) for (var k2 in STN) if (n === STN[k2]) { st = k2; n = ''; break; }
    var ver = VERIFIED.map(function (v) { return { label: J[v[2]].name, key: v[2], tag: 'Verified' }; });
    ver.forEach(function (v) { if ((!st || v.label.slice(-2) === st) && (!n || norm(v.label).indexOf(n) >= 0)) out.push(v); });
    if (out.length) out.unshift({ head: 'Fully verified cities' });
    if (!ALL) return out;
    if (!n) {
      var top = [];
      for (var t = 0; t < ALL.length && top.length < (st ? 400 : 150); t++) {
        var b2 = ALL[t]; if (st && b2[1] !== st) continue;
        if (VERIFIED.some(function (v) { return v[0] === b2[0] && v[1] === b2[1]; })) continue;
        top.push(row(b2));
      }
      out.push({ head: st ? 'Permit offices in ' + STN[st].replace(/\b[a-z]/g, function (c) { return c.toUpperCase(); }) + ', most homes permitted first' : 'Largest permit offices, most homes permitted first. Type to find any of the 20,079.' });
      return out.concat(top);
    }
    var hits = [];
    for (var i = 0; i < ALL.length && hits.length < 400; i++) {
      var a = ALL[i]; if (st && a[1] !== st) continue;
      var nn = norm(a[0]), p = nn.indexOf(n); if (p < 0) continue;
      if (VERIFIED.some(function (v) { return v[0] === a[0] && v[1] === a[1]; })) continue;
      hits.push({ a: a, score: p === 0 ? 0 : nn.charAt(p - 1) === ' ' ? 1 : 2 });
    }
    hits.sort(function (x, y) { return x.score - y.score || y.a[2] - x.a[2]; });
    if (hits.length) out.push({ head: 'Permit offices' });
    hits.slice(0, 40).forEach(function (h) { out.push(row(h.a)); });
    return out;
  }
  function row(a) {
    var prof = profileFor(a[1], a[0]);
    return { label: a[0] + ', ' + a[1], place: { n: a[0], s: a[1], u: a[2] }, key: prof, tag: prof === 'ca' ? 'State code + plan check' : /^(vt|tx|pa|tn|wv)$/.test(prof) ? 'State rules only' : prof === 'us' ? 'Not verified yet' : 'State code verified' };
  }
  function fillList(list, res, idp, onPick) {
    list.innerHTML = ''; var sel = [];
    res.forEach(function (o) {
      if (o.head) { list.appendChild(el('li', { class: 'gpb-head', role: 'presentation', text: o.head })); return; }
      var i = sel.length; sel.push(o);
      var li = el('li', { id: idp + i, role: 'option', 'aria-selected': 'false' }, [el('span', { text: o.label }), el('span', { class: 'gpb-tag' + (o.tag === 'Verified' || /^State code/.test(o.tag) ? ' ok' : ''), text: o.tag })]);
      li.addEventListener('mousedown', function (e) { e.preventDefault(); onPick(o); });
      list.appendChild(li);
    });
    return sel;
  }
  function choose(opt) {
    var cur = state(); cur.on = true;
    if (opt.place) {
      var v = VERIFIED.filter(function (x) { return x[0] === opt.place.n && x[1] === opt.place.s; })[0];
      if (v) { cur.j = v[2]; cur.place = null; } else { cur.j = opt.key; cur.place = opt.place; }
    } else { cur.j = opt.key; cur.place = null; }
    save(cur); render('gpb-kind');
  }
  function authPicker(b, jd) {
    var cur = b.j === 'ca' && !b.place ? '' : jd.name;
    var input = el('input', { id: 'gpb-j', type: 'text', role: 'combobox', 'aria-expanded': 'false', 'aria-controls': 'gpb-jl', 'aria-autocomplete': 'list', autocomplete: 'off', value: cur, placeholder: 'Choose a permit office' });
    var list = el('ul', { id: 'gpb-jl', class: 'gpb-list', role: 'listbox', hidden: true });
    var opts = [], act = -1;
    function show() {
      var q = input.value === cur ? '' : input.value;
      act = -1; opts = fillList(list, search(q), 'gpb-o', choose);
      if (q && ALL && !opts.length) list.appendChild(el('li', { class: 'gpb-empty', text: 'No U.S. permit office by that name. In some places the county issues the city’s permits, so try the county. You can also add the state, like “Springfield IL”.' }));
      if (!ALL) list.appendChild(el('li', { class: 'gpb-empty', text: 'Loading all 20,079 permit offices…' }));
      list.hidden = false; input.setAttribute('aria-expanded', 'true');
    }
    function hide() { list.hidden = true; input.setAttribute('aria-expanded', 'false'); input.removeAttribute('aria-activedescendant'); }
    function mark(i) {
      act = i; [].forEach.call(list.querySelectorAll('[role=option]'), function (li, k) { li.setAttribute('aria-selected', k === i ? 'true' : 'false'); });
      if (i >= 0) { input.setAttribute('aria-activedescendant', 'gpb-o' + i); var li = document.getElementById('gpb-o' + i); if (li) li.scrollIntoView({ block: 'nearest' }); }
    }
    input.addEventListener('focus', function () { input.select(); var p = loadAll(); show(); if (p && !ALL) p.then(function () { if (document.activeElement === input) show(); }); });
    input.addEventListener('input', function () { var p = loadAll(); show(); if (p && !ALL) p.then(function () { if (document.activeElement === input) show(); }); });
    input.addEventListener('blur', function () { setTimeout(function () { hide(); if (input.isConnected) input.value = cur; }, 120); });
    input.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown') { e.preventDefault(); if (list.hidden) show(); mark(Math.min(act + 1, opts.length - 1)); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); mark(Math.max(act - 1, 0)); }
      else if (e.key === 'Enter') { e.preventDefault(); if (opts[act >= 0 ? act : 0]) choose(opts[act >= 0 ? act : 0]); }
      else if (e.key === 'Escape' && !list.hidden) { e.stopPropagation(); hide(); input.value = cur; }
    });
    return el('div', { class: 'gpb-pick' }, [
      el('label', { for: 'gpb-j' }, ['Permitting authority']),
      el('div', { class: 'gpb-combo' }, [input, list]),
      el('small', { text: 'All 20,079 U.S. permit offices in the Census Bureau’s permit survey. Statewide codes are verified in 28 states and D.C.; five cities are fully verified.' })
    ]);
  }

  function sheet(b, jd) {
    var kindLabel = (KINDS.filter(function (k) { return k[0] === b.kind; })[0] || KINDS[0])[1];
    var codes = jd.codes(b);
    var sec = [];

    sec.push(el('header', null, [
      el('p', { class: 'k', text: 'Project brief' }),
      el('h2', { text: b.addr || 'Untitled project' }),
      el('p', { class: 'meta', text: jd.short + ' · ' + kindLabel + ' · Application ' + fmtDate(b.date) }),
      b.place ? el('p', { class: 'gpb-src', style: 'margin-top:6px' }, ['New single-family homes permitted here, January–October 2026: ' + Number(b.place.u || 0).toLocaleString() + '. ', srcLinks([S.bps])]) : null
    ]));
    var cv = coverage(b, jd);
    sec.push(el('div', { class: 'gpb-cov' }, [el('span', { class: 'gpb-tag' + (/^(Verified|State code)/.test(cv[0]) ? ' ok' : ''), text: cv[0] }), el('span', { text: cv[1] })]));
    var nc = nextChange(b, jd);
    if (nc) sec.push(el('div', { class: 'gpb-warn', role: 'note' }, [
      el('b', { text: 'Code change ahead' }),
      el('p', { text: 'On ' + fmtDate(nc.date) + ', ' + nc.days + ' day' + (nc.days === 1 ? '' : 's') + ' after your application date, the code changes to ' + nc.what + '. If the application slips past that date, the drawings have to meet the new edition. ' }),
      srcLinks(nc.src)
    ]));

    var cs = [el('h3', { text: 'Codes this project is reviewed under' })];
    if (codes.lead) cs.push(el('div', { class: 'gpb-lead' }, [el('p', { text: codes.lead }), codes.leadSrc ? el('p', null, [srcLinks(codes.leadSrc)]) : null]));
    if (codes.rows.length) {
      var tb = el('tbody');
      codes.rows.forEach(function (r) { tb.appendChild(el('tr', null, [el('td', { text: r[0] }), el('td', null, [el('div', { text: r[1] }), srcLinks([r[2]])])])); });
      cs.push(el('table', null, [el('thead', null, [el('tr', null, [el('th', { scope: 'col', text: 'Code' }), el('th', { scope: 'col', text: 'Edition and source' })])]), tb]));
    }
    jd.local(b).forEach(function (x) { cs.push(el('p', { style: 'margin-top:10px', text: x.t })); });
    sec.push(el('section', null, cs));

    var rules = jd.rules(b);
    if (rules.length) {
      sec.push(el('section', null, [el('h3', { text: 'Worth knowing before you draw' }), el('ul', null, rules.map(function (r) { return el('li', null, [r.t + ' ', srcLinks(r.s)]); }))]));
    }

    var z = b.z, zs = [el('h3', { text: 'Zoning' })];
    if (jd.zoning && jd.zoning.label) zs.push(el('p', null, ['District standards come from the ' + jd.zoning.label + '. ', srcLinks([jd.zoning.ord])]));
    else if (jd.zoning) zs.push(el('p', null, ['District standards come from the ', el('a', { href: jd.zoning.ord.u, target: '_blank', rel: 'noopener noreferrer', text: jd.zoning.ord.t }), '.']));
    else zs.push(el('p', { text: 'District standards come from the city’s or county’s zoning code.' }));
    var zr = [['Zoning district', z.district, null], ['Front setback', num(z.front), 'ft'], ['Side setback', num(z.side), 'ft'], ['Rear setback', num(z.rear), 'ft'], ['Maximum height', num(z.height), 'ft'], ['Maximum lot coverage', num(z.cover), '%']];
    var any = zr.some(function (r) { return r[1]; });
    if (any) {
      var zb = el('tbody');
      zr.forEach(function (r) {
        zb.appendChild(el('tr', null, [el('td', { text: r[0] }), el('td', null, r[1] ? [String(r[1]) + (r[2] === '%' ? '% maximum' : r[2] === 'ft' ? (/height/i.test(r[0]) ? ' ft maximum' : ' ft minimum') : ''), el('span', { class: 'gpb-yours', text: 'Entered by you' })] : [el('span', { class: 'gpb-none', text: 'Not entered' })])]));
      });
      zs.push(el('table', null, [zb]));
      zs.push(el('p', { class: 'gpb-src', style: 'margin-top:8px', text: 'Golden Permit hasn’t verified these numbers. They’re what you entered from the zoning code.' }));
    } else {
      zs.push(el('p', { class: 'gpb-none', style: 'margin-top:8px', text: 'No zoning numbers entered. Enter the district’s setbacks in the brief and the plan check will compare them with the site plan.' }));
    }
    sec.push(el('section', null, zs));

    var proc = jd.process(b);
    if (proc.length) sec.push(el('section', null, [el('h3', { text: 'Review and timing' }), el('ul', null, proc.map(function (r) { return el('li', null, [r.t + ' ', srcLinks(r.s)]); }))]));

    var ck = [el('h3', { text: 'Plan check' })], box = el('div', { class: 'gpb-check' });
    if (jd.check) {
      box.appendChild(el('p', { text: codes.edition ? 'Golden Permit checks this project’s sheets against the ' + codes.edition + ' California codes, the edition your application date falls in. Notes that cite an older edition get flagged.' : 'Pick an application date from 2020 through 2028 to set the code edition the check expects.' }));
      if (any && (num(z.front) || num(z.side) || num(z.rear))) box.appendChild(el('p', { text: 'Setbacks labeled on a site plan are compared with the minimums you entered.' }));
      box.appendChild(el('div', { class: 'gpb-row', style: 'margin-top:12px' }, [
        el('button', { class: 'btn btn-primary btn-sm', type: 'button', on: { click: function () { go('upload'); } }, text: 'Check a plan set' }),
        el('button', { class: 'btn btn-ghost btn-sm', type: 'button', on: { click: function () { go('demo'); } }, text: 'Try it on the demo plan' })
      ]));
    } else {
      box.appendChild(el('p', { text: (jd.state || jd.st) === 'FL'
        ? 'Golden Permit checks ' + jd.short + ' plans against the Florida Building Code, Residential. Those rules are drafts until each citation is verified, so treat the findings as leads, not a full review.'
        : 'Code checks for ' + jd.short + ' aren’t built yet. Golden Permit runs only its general checks on these plans and lists every code check it skipped as not checked. This brief is what we can give you for ' + jd.short + ' now.' }));
    }
    ck.push(box);
    sec.push(el('section', null, ck));

    sec.push(el('p', { class: 'gpb-foot', text: 'Sources checked ' + CHECKED + '. Codes and ordinances change, so confirm with the ' + (b.j === 'ca' && !b.place ? 'building department' : jd.short.replace(/, [A-Z]{2}$/, '') + ' building and zoning staff') + ' before you submit. This brief is a starting point, not a determination by the city.' }));

    return el('article', { class: 'gpb-sheet', 'aria-label': 'Project brief' }, sec);
  }

  async function download() {
    var btn = document.getElementById('gpb-dl'), sh = root.querySelector('.gpb-sheet');
    if (!sh) return;
    var b = state(), name = 'Project brief' + (b.addr ? ', ' + b.addr : '');
    var page = '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + name.replace(/[<&]/g, '') + '</title><style>' +
      ':root{--ink:#14130f;--line:#e6e0d3;--gold-deep:#8a6410;--gold-soft:#fbf3da;--gold-line:#ebd28a;--surface:#fff}' +
      'body{margin:0;background:#fff;color:#14130f;font-family:system-ui,-apple-system,"Segoe UI",sans-serif}main{max-width:820px;margin:0 auto;padding:32px 24px}' +
      css.replace(/@media print\{[\s\S]*$/, '') +
      '.gpb-sheet{border:0!important;padding:0!important}.gpb-check .gpb-row{display:none}@media print{a{color:inherit}}' +
      '</style></head><body><main>' + sh.outerHTML + '</main></body></html>';
    var file = name.replace(/[^A-Za-z0-9 _.-]+/g, '').trim().replace(/\s+/g, '-') + '.html';
    var blob = new Blob([page], { type: 'text/html' }), ok = false;
    try {
      var c = window.claude && window.claude.use ? await window.claude.use('downloads') : null;
      if (c) { await c.save({ filename: file, data: blob }); ok = true; }
    } catch (e) { if (e && e.code === 'declined') return; }
    if (!ok) {
      var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = file; document.body.appendChild(a); a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
    }
    if (btn) { btn.textContent = 'Downloaded'; setTimeout(function () { if (btn.isConnected) btn.textContent = 'Download brief'; }, 2000); }
  }

  function go(what) {
    if (what === 'upload') { picker().click(); return; }
    close();
    setTimeout(function () { if (typeof window.__gpDemo === 'function') window.__gpDemo(); }, 30);
  }
  var pick;
  function picker() {
    if (pick) return pick;
    pick = el('input', { type: 'file', accept: 'application/pdf,image/png,image/jpeg,image/webp', class: 'sr-only', 'aria-hidden': 'true', tabindex: '-1' });
    pick.addEventListener('change', function () {
      var f = pick.files && pick.files[0]; pick.value = '';
      if (!f) return;
      close();
      setTimeout(function () {
        if (typeof window.__gpOnFile === 'function') window.__gpOnFile(f);
        else if (typeof window.__gpUpload === 'function') window.__gpUpload();
      }, 30);
    });
    document.body.appendChild(pick);
    return pick;
  }

  function open() {
    build(); lastFocus = document.activeElement; render(); root.hidden = false;
    document.documentElement.style.overflow = 'hidden';
    var f = document.getElementById('gpb-addr'); if (f) f.focus();
  }
  function close() {
    if (!root) return; root.hidden = true; document.documentElement.style.overflow = '';
    if (lastFocus && lastFocus.focus) try { lastFocus.focus(); } catch (e) {}
  }
  window.__gpOpenBrief = open;
  if (/^#\/?brief$/.test(location.hash)) setTimeout(open, 0);
})();
