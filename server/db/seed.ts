import { sql } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import {
  commonManifoldLocations,
  customers,
  priceCategories,
  priceItems,
  quantityRules,
  regulatorRules,
  systemSettings,
} from '../../src/db/schema.ts';
import {
  DEFAULT_COMMON_MANIFOLDS,
  DEFAULT_REGULATOR_RULES,
} from '../engine/calculations.ts';

interface SeedCategory {
  code: string;
  name: string;
  quoteScope: 'BA_EQUIPMENT' | 'MATERIAL' | 'COMPRESSOR' | 'SCBA_30MIN' | 'ESCAPE_15MIN';
  sortOrder: number;
}

interface SeedPriceItem {
  categoryCode: string;
  partNo: string;
  description: string;
  unit: string;
  unitLandedCost: number;
  defaultMarkUpPct: number;
  optionGroup?: string | null;
  optionValue?: string | null;
  sortOrder: number;
  rule: {
    formulaKey: string;
    multiplier?: number;
    fixedQuantity?: number;
    notes?: string;
  };
}

export const SEED_CATEGORIES: SeedCategory[] = [
  { code: 'CAT_01_CASCADE', name: '1. Cascade Racks & 50L 300-Bar Cylinders', quoteScope: 'BA_EQUIPMENT', sortOrder: 1 },
  { code: 'CAT_02_MANIFOLDS', name: '2. Breathing Air Manifolds (with Pressure Gauge)', quoteScope: 'BA_EQUIPMENT', sortOrder: 2 },
  { code: 'CAT_03_GRP_BOX', name: '3. Manifold Storage Boxes (Yellow GRP)', quoteScope: 'BA_EQUIPMENT', sortOrder: 3 },
  { code: 'CAT_04_MAN_COUPLINGS', name: '4. Manifold Quick Couplings & Dust Caps', quoteScope: 'BA_EQUIPMENT', sortOrder: 4 },
  { code: 'CAT_05_REG_OPEN', name: '5. Regulator Panels (Without Cabinet)', quoteScope: 'BA_EQUIPMENT', sortOrder: 5 },
  { code: 'CAT_06_REG_SS316', name: '6. Regulator Panels – SS-316 Yellow Cabinet (Glass View)', quoteScope: 'BA_EQUIPMENT', sortOrder: 6 },
  { code: 'CAT_07_REG_GRP', name: '7. Regulator Panels – GRP Yellow Cabinet (Glass View)', quoteScope: 'BA_EQUIPMENT', sortOrder: 7 },
  { code: 'CAT_08_LP_HOSES', name: '8. Low Pressure Breathing Air Hoses', quoteScope: 'BA_EQUIPMENT', sortOrder: 8 },
  { code: 'CAT_09_HOSE_COUPLERS', name: '9. Hose Quick Couplers', quoteScope: 'BA_EQUIPMENT', sortOrder: 9 },
  { code: 'CAT_10_HP_HOSES', name: '10. High Pressure Interconnecting Hoses', quoteScope: 'BA_EQUIPMENT', sortOrder: 10 },
  { code: 'CAT_11_COMPRESSOR', name: '11. Breathing Air Compressor Package', quoteScope: 'BA_EQUIPMENT', sortOrder: 11 },
  { code: 'CAT_12_SCBA_30', name: '12. 30-Minute Self-Contained Breathing Apparatus (SCBA)', quoteScope: 'BA_EQUIPMENT', sortOrder: 12 },
  { code: 'CAT_13_ESCAPE_15', name: '13. 15-Minute Emergency Escape Breathing Sets', quoteScope: 'BA_EQUIPMENT', sortOrder: 13 },
  { code: 'CAT_14_FILLING', name: '14. High Pressure Cylinder Filling Station', quoteScope: 'BA_EQUIPMENT', sortOrder: 14 },
  { code: 'CAT_15_LIFEBOAT', name: '15. Lifeboat Breathing Air Distribution System', quoteScope: 'BA_EQUIPMENT', sortOrder: 15 },
  { code: 'CAT_16_AIR_TEST', name: '16. Breathing Air Quality Test Kit & Connection', quoteScope: 'BA_EQUIPMENT', sortOrder: 16 },
  { code: 'CAT_17_ACCESSORIES', name: '17. Safety & Distribution Accessories', quoteScope: 'BA_EQUIPMENT', sortOrder: 17 },
  { code: 'CAT_18_SERVICES', name: '18. Engineering, Commissioning & Certification', quoteScope: 'BA_EQUIPMENT', sortOrder: 18 },
  { code: 'CAT_19_MATERIAL', name: '19. Installation Consumables & SS-316L Tubing (MATERIAL)', quoteScope: 'MATERIAL', sortOrder: 19 },
  // Standalone quote catalogs (Section 5.5)
  { code: 'STD_COMPRESSOR', name: 'Standalone Breathing Air Compressor Package', quoteScope: 'COMPRESSOR', sortOrder: 101 },
  { code: 'STD_SCBA_30', name: 'Standalone 30-Minute SCBA Package', quoteScope: 'SCBA_30MIN', sortOrder: 102 },
  { code: 'STD_ESCAPE_15', name: 'Standalone 15-Minute Escape Set Package', quoteScope: 'ESCAPE_15MIN', sortOrder: 103 },
];

export const SEED_ITEMS: SeedPriceItem[] = [
  // 1. Cascade Racks
  {
    categoryCode: 'CAT_01_CASCADE',
    partNo: 'SMSG-CR-10',
    description: '10-Cylinder Galvanized Offshore Cascade Rack c/w 50L × 300 Bar Cylinders & HP Manifold',
    unit: 'Set',
    unitLandedCost: 24500,
    defaultMarkUpPct: 0.3,
    sortOrder: 1,
    rule: { formulaKey: 'CASCADE_RACK_10', notes: 'Full 10-cylinder racks from 300-bar cylinder count' },
  },
  {
    categoryCode: 'CAT_01_CASCADE',
    partNo: 'SMSG-CR-08',
    description: '8-Cylinder Offshore Cascade Rack c/w 50L × 300 Bar Cylinders & HP Manifold',
    unit: 'Set',
    unitLandedCost: 20200,
    defaultMarkUpPct: 0.3,
    sortOrder: 2,
    rule: { formulaKey: 'CASCADE_RACK_8', notes: 'Remainder 8–9 cylinders' },
  },
  {
    categoryCode: 'CAT_01_CASCADE',
    partNo: 'SMSG-CR-06',
    description: '6-Cylinder Offshore Cascade Rack c/w 50L × 300 Bar Cylinders & HP Manifold',
    unit: 'Set',
    unitLandedCost: 15800,
    defaultMarkUpPct: 0.3,
    sortOrder: 3,
    rule: { formulaKey: 'CASCADE_RACK_6', notes: 'Remainder 6–7 cylinders' },
  },
  {
    categoryCode: 'CAT_01_CASCADE',
    partNo: 'SMSG-CR-04',
    description: '4-Cylinder Offshore Cascade Rack c/w 50L × 300 Bar Cylinders & HP Manifold',
    unit: 'Set',
    unitLandedCost: 11400,
    defaultMarkUpPct: 0.3,
    sortOrder: 4,
    rule: { formulaKey: 'CASCADE_RACK_4', notes: 'Remainder 4–5 cylinders' },
  },
  {
    categoryCode: 'CAT_01_CASCADE',
    partNo: 'SMSG-CR-02',
    description: '2-Cylinder Offshore Cascade Rack c/w 50L × 300 Bar Cylinders & HP Manifold',
    unit: 'Set',
    unitLandedCost: 6200,
    defaultMarkUpPct: 0.3,
    sortOrder: 5,
    rule: { formulaKey: 'CASCADE_RACK_2', notes: 'Remainder 1–3 cylinders' },
  },

  // 2. Breathing Air Manifolds
  {
    categoryCode: 'CAT_02_MANIFOLDS',
    partNo: 'SMSG-MAN-10',
    description: '10-Outlet SS-316 Breathing Air Muster Manifold c/w Pressure Gauge (excl. QCs)',
    unit: 'Nos',
    unitLandedCost: 820,
    defaultMarkUpPct: 0.3,
    sortOrder: 1,
    rule: { formulaKey: 'MUSTER_MANIFOLD_10', notes: 'Total Muster Station Manifolds (with Schedule G if enabled)' },
  },
  {
    categoryCode: 'CAT_02_MANIFOLDS',
    partNo: 'SMSG-MAN-04',
    description: '4-Outlet SS-316 Common Area Breathing Air Manifold c/w Pressure Gauge',
    unit: 'Nos',
    unitLandedCost: 480,
    defaultMarkUpPct: 0.3,
    sortOrder: 2,
    rule: { formulaKey: 'COMMON_MANIFOLD_4', notes: '4-outlet common manifolds (Drill Floor)' },
  },
  {
    categoryCode: 'CAT_02_MANIFOLDS',
    partNo: 'SMSG-MAN-02',
    description: '2-Outlet SS-316 Common Area Breathing Air Manifold c/w Pressure Gauge',
    unit: 'Nos',
    unitLandedCost: 340,
    defaultMarkUpPct: 0.3,
    sortOrder: 3,
    rule: { formulaKey: 'COMMON_MANIFOLD_2', notes: '2-outlet common manifolds (Mud Pit, Engine, Pump)' },
  },
  {
    categoryCode: 'CAT_02_MANIFOLDS',
    partNo: 'SMSG-MAN-01',
    description: '1-Outlet SS-316 Single-Point Breathing Air Manifold c/w Pressure Gauge',
    unit: 'Nos',
    unitLandedCost: 260,
    defaultMarkUpPct: 0.3,
    sortOrder: 4,
    rule: { formulaKey: 'COMMON_MANIFOLD_1', notes: '1-outlet common manifolds & crane cabins' },
  },

  // 3. Manifold Storage Boxes (Yellow GRP)
  {
    categoryCode: 'CAT_03_GRP_BOX',
    partNo: 'SMSG-GRP-10',
    description: 'Yellow GRP Weatherproof Manifold Storage Cabinet (10-Outlet Muster Size) c/w Cover',
    unit: 'Nos',
    unitLandedCost: 540,
    defaultMarkUpPct: 0.3,
    sortOrder: 1,
    rule: { formulaKey: 'GRP_BOX_10', notes: '1 GRP box per 10-outlet muster manifold' },
  },
  {
    categoryCode: 'CAT_03_GRP_BOX',
    partNo: 'SMSG-GRP-COM',
    description: 'Yellow GRP Weatherproof Manifold Storage Cabinet (Common Area 1–4 Outlet Size)',
    unit: 'Nos',
    unitLandedCost: 310,
    defaultMarkUpPct: 0.3,
    sortOrder: 2,
    rule: { formulaKey: 'GRP_BOX_COMMON', notes: '1 GRP box per common area manifold' },
  },

  // 4. Manifold Quick Couplings & Dust Caps (Option-filtered by Coupling Brand)
  {
    categoryCode: 'CAT_04_MAN_COUPLINGS',
    partNo: 'SMSG-MQC-DKLOK',
    description: 'DK-LOK SS-316 Manifold Quick Coupling Socket c/w Dust Cap',
    unit: 'Nos',
    unitLandedCost: 68,
    defaultMarkUpPct: 0.3,
    optionGroup: 'COUPLING_BRAND',
    optionValue: 'DK-LOK',
    sortOrder: 1,
    rule: { formulaKey: 'ACTIVE_TOTAL_OUTLETS', notes: '1 quick coupling + dust cap per active outlet' },
  },
  {
    categoryCode: 'CAT_04_MAN_COUPLINGS',
    partNo: 'SMSG-MQC-FOSTER',
    description: 'FOSTER SS-316 Manifold Quick Coupling Socket c/w Dust Cap',
    unit: 'Nos',
    unitLandedCost: 72,
    defaultMarkUpPct: 0.3,
    optionGroup: 'COUPLING_BRAND',
    optionValue: 'FOSTER',
    sortOrder: 2,
    rule: { formulaKey: 'ACTIVE_TOTAL_OUTLETS', notes: '1 quick coupling + dust cap per active outlet' },
  },
  {
    categoryCode: 'CAT_04_MAN_COUPLINGS',
    partNo: 'SMSG-MQC-HANSEN',
    description: 'HANSEN SS-316 Manifold Quick Coupling Socket c/w Dust Cap',
    unit: 'Nos',
    unitLandedCost: 75,
    defaultMarkUpPct: 0.3,
    optionGroup: 'COUPLING_BRAND',
    optionValue: 'HANSEN',
    sortOrder: 3,
    rule: { formulaKey: 'ACTIVE_TOTAL_OUTLETS', notes: '1 quick coupling + dust cap per active outlet' },
  },
  {
    categoryCode: 'CAT_04_MAN_COUPLINGS',
    partNo: 'SMSG-MQC-CEJN',
    description: 'CEJN SS-316 Safety Manifold Quick Coupling Socket c/w Dust Cap',
    unit: 'Nos',
    unitLandedCost: 82,
    defaultMarkUpPct: 0.3,
    optionGroup: 'COUPLING_BRAND',
    optionValue: 'CEJN',
    sortOrder: 4,
    rule: { formulaKey: 'ACTIVE_TOTAL_OUTLETS', notes: '1 quick coupling + dust cap per active outlet' },
  },

  // 5–7. Regulator Panels (Option-filtered by Cabinet Type)
  {
    categoryCode: 'CAT_05_REG_OPEN',
    partNo: 'SMSG-REG-OPEN-8',
    description: '8-Regulator High-Flow Distribution Panel (Open Frame, Without Cabinet)',
    unit: 'Set',
    unitLandedCost: 5400,
    defaultMarkUpPct: 0.3,
    optionGroup: 'CABINET_TYPE',
    optionValue: 'NONE',
    sortOrder: 1,
    rule: { formulaKey: 'REG_PANEL_8', notes: 'Groups of 8 regulators' },
  },
  {
    categoryCode: 'CAT_05_REG_OPEN',
    partNo: 'SMSG-REG-OPEN-2',
    description: '2-Regulator Auxiliary Distribution Panel (Open Frame, Without Cabinet)',
    unit: 'Set',
    unitLandedCost: 1850,
    defaultMarkUpPct: 0.3,
    optionGroup: 'CABINET_TYPE',
    optionValue: 'NONE',
    sortOrder: 2,
    rule: { formulaKey: 'REG_PANEL_REMAINDER', notes: 'Remainder regulators' },
  },
  {
    categoryCode: 'CAT_06_REG_SS316',
    partNo: 'SMSG-REG-SS-8',
    description: '8-Regulator Panel in Yellow SS-316 Cabinet c/w Toughened Glass View & Relief Valves',
    unit: 'Set',
    unitLandedCost: 8900,
    defaultMarkUpPct: 0.3,
    optionGroup: 'CABINET_TYPE',
    optionValue: 'SS-316',
    sortOrder: 1,
    rule: { formulaKey: 'REG_PANEL_8', notes: 'Groups of 8 regulators in SS-316 cabinet' },
  },
  {
    categoryCode: 'CAT_06_REG_SS316',
    partNo: 'SMSG-REG-SS-2',
    description: '2-Regulator Panel in Yellow SS-316 Cabinet c/w Toughened Glass View & Relief Valves',
    unit: 'Set',
    unitLandedCost: 3450,
    defaultMarkUpPct: 0.3,
    optionGroup: 'CABINET_TYPE',
    optionValue: 'SS-316',
    sortOrder: 2,
    rule: { formulaKey: 'REG_PANEL_REMAINDER', notes: 'Remainder regulators in SS-316 cabinet' },
  },
  {
    categoryCode: 'CAT_07_REG_GRP',
    partNo: 'SMSG-REG-GRP-8',
    description: '8-Regulator Panel in Yellow GRP Cabinet c/w Glass View & Relief Valves',
    unit: 'Set',
    unitLandedCost: 7200,
    defaultMarkUpPct: 0.3,
    optionGroup: 'CABINET_TYPE',
    optionValue: 'GRP',
    sortOrder: 1,
    rule: { formulaKey: 'REG_PANEL_8', notes: 'Groups of 8 regulators in GRP cabinet' },
  },
  {
    categoryCode: 'CAT_07_REG_GRP',
    partNo: 'SMSG-REG-GRP-2',
    description: '2-Regulator Panel in Yellow GRP Cabinet c/w Glass View & Relief Valves',
    unit: 'Set',
    unitLandedCost: 2800,
    defaultMarkUpPct: 0.3,
    optionGroup: 'CABINET_TYPE',
    optionValue: 'GRP',
    sortOrder: 2,
    rule: { formulaKey: 'REG_PANEL_REMAINDER', notes: 'Remainder regulators in GRP cabinet' },
  },

  // 8. Low Pressure Hoses
  {
    categoryCode: 'CAT_08_LP_HOSES',
    partNo: 'SMSG-LPH-25',
    description: '25 ft Antistatic Low Pressure Breathing Air Hose (Crimped Both Ends)',
    unit: 'Nos',
    unitLandedCost: 74,
    defaultMarkUpPct: 0.3,
    sortOrder: 1,
    rule: { formulaKey: 'LP_HOSE_25FT', notes: '55% of active outlets fitted with 25 ft LP hose' },
  },
  {
    categoryCode: 'CAT_08_LP_HOSES',
    partNo: 'SMSG-LPH-50',
    description: '50 ft Antistatic Low Pressure Breathing Air Hose (Crimped Both Ends)',
    unit: 'Nos',
    unitLandedCost: 118,
    defaultMarkUpPct: 0.3,
    sortOrder: 2,
    rule: { formulaKey: 'LP_HOSE_50FT', notes: '45% of active outlets fitted with 50 ft LP hose' },
  },

  // 9. Hose Quick Couplers (Option-filtered)
  {
    categoryCode: 'CAT_09_HOSE_COUPLERS',
    partNo: 'SMSG-HQC-DKLOK',
    description: 'DK-LOK Male/Female Hose Quick Coupler Assembly (SS-316)',
    unit: 'Nos',
    unitLandedCost: 42,
    defaultMarkUpPct: 0.3,
    optionGroup: 'COUPLING_BRAND',
    optionValue: 'DK-LOK',
    sortOrder: 1,
    rule: { formulaKey: 'HOSE_COUPLERS_2X', notes: '2 couplers per active breathing air hose' },
  },
  {
    categoryCode: 'CAT_09_HOSE_COUPLERS',
    partNo: 'SMSG-HQC-FOSTER',
    description: 'FOSTER Male/Female Hose Quick Coupler Assembly (SS-316)',
    unit: 'Nos',
    unitLandedCost: 45,
    defaultMarkUpPct: 0.3,
    optionGroup: 'COUPLING_BRAND',
    optionValue: 'FOSTER',
    sortOrder: 2,
    rule: { formulaKey: 'HOSE_COUPLERS_2X', notes: '2 couplers per active breathing air hose' },
  },
  {
    categoryCode: 'CAT_09_HOSE_COUPLERS',
    partNo: 'SMSG-HQC-HANSEN',
    description: 'HANSEN Male/Female Hose Quick Coupler Assembly (SS-316)',
    unit: 'Nos',
    unitLandedCost: 47,
    defaultMarkUpPct: 0.3,
    optionGroup: 'COUPLING_BRAND',
    optionValue: 'HANSEN',
    sortOrder: 3,
    rule: { formulaKey: 'HOSE_COUPLERS_2X', notes: '2 couplers per active breathing air hose' },
  },
  {
    categoryCode: 'CAT_09_HOSE_COUPLERS',
    partNo: 'SMSG-HQC-CEJN',
    description: 'CEJN Safety Male/Female Hose Quick Coupler Assembly (SS-316)',
    unit: 'Nos',
    unitLandedCost: 52,
    defaultMarkUpPct: 0.3,
    optionGroup: 'COUPLING_BRAND',
    optionValue: 'CEJN',
    sortOrder: 4,
    rule: { formulaKey: 'HOSE_COUPLERS_2X', notes: '2 couplers per active breathing air hose' },
  },

  // 10. High Pressure Hoses
  {
    categoryCode: 'CAT_10_HP_HOSES',
    partNo: 'SMSG-HPH-100',
    description: '100 ft High Pressure 350-Bar Interconnecting Cascade Hose (SS-316 Braided)',
    unit: 'Nos',
    unitLandedCost: 890,
    defaultMarkUpPct: 0.3,
    sortOrder: 1,
    rule: { formulaKey: 'HP_HOSE_100FT', notes: '1 HP hose per cascade rack bank' },
  },

  // 11. Breathing Air Compressor (Section 6 exact prices: ME-320E=32,000, ME-320D=37,000)
  {
    categoryCode: 'CAT_11_COMPRESSOR',
    partNo: 'SMSG-CMP-ME320E',
    description: 'Breathing Air Compressor ME-320E (Electric Driven, 300 Bar, Offshore Skid) c/w Purification',
    unit: 'Set',
    unitLandedCost: 32000,
    defaultMarkUpPct: 0.3,
    optionGroup: 'COMPRESSOR_TYPE',
    optionValue: 'ME-320E',
    sortOrder: 1,
    rule: { formulaKey: 'SELECTED_COMPRESSOR', notes: '1 selected electric compressor' },
  },
  {
    categoryCode: 'CAT_11_COMPRESSOR',
    partNo: 'SMSG-CMP-ME320D',
    description: 'Breathing Air Compressor ME-320D (Diesel Driven, 300 Bar, Offshore Zone-2 Skid)',
    unit: 'Set',
    unitLandedCost: 37000,
    defaultMarkUpPct: 0.3,
    optionGroup: 'COMPRESSOR_TYPE',
    optionValue: 'ME-320D',
    sortOrder: 2,
    rule: { formulaKey: 'SELECTED_COMPRESSOR', notes: '1 selected diesel compressor' },
  },
  {
    categoryCode: 'CAT_11_COMPRESSOR',
    partNo: 'SMSG-CMP-ME13D',
    description: 'High-Temperature Tropicalized Compressor ME-13-D (55°C Ambient Rated, Offshore Skid)',
    unit: 'Set',
    unitLandedCost: 44500,
    defaultMarkUpPct: 0.3,
    optionGroup: 'COMPRESSOR_TYPE',
    optionValue: 'ME-13-D',
    sortOrder: 3,
    rule: { formulaKey: 'SELECTED_COMPRESSOR', notes: '1 selected high-temp compressor' },
  },
  {
    categoryCode: 'CAT_11_COMPRESSOR',
    partNo: 'SMSG-CMP-H2S',
    description: 'Online H2S & CO Intake Gas Monitor with Auto-Shutdown Interlock for BA Compressor',
    unit: 'Set',
    unitLandedCost: 4850,
    defaultMarkUpPct: 0.3,
    sortOrder: 4,
    rule: { formulaKey: 'FIXED', fixedQuantity: 1, notes: 'Mandatory Aramco H2S intake sensor' },
  },

  // 12. 30-Min SCBA Sets
  {
    categoryCode: 'CAT_12_SCBA_30',
    partNo: 'SMSG-SCBA30-COM',
    description: '30-Minute SCBA Set (Scott Contour 120 / Propak) c/w Integrated Radio Communications',
    unit: 'Set',
    unitLandedCost: 2150,
    defaultMarkUpPct: 0.3,
    sortOrder: 1,
    rule: { formulaKey: 'SCBA_30_COMMS', notes: 'Standard 30-min SCBA with comms (18)' },
  },
  {
    categoryCode: 'CAT_12_SCBA_30',
    partNo: 'SMSG-SCBA30-STD',
    description: '30-Minute SCBA Set (Scott Contour 120 / Propak) Without Communications',
    unit: 'Set',
    unitLandedCost: 1680,
    defaultMarkUpPct: 0.3,
    sortOrder: 2,
    rule: { formulaKey: 'SCBA_30_NOCOMMS', notes: 'Standard 30-min SCBA without comms (18)' },
  },

  // 13. 15-Min Escape Sets (Section 6 exact prices: 930 w/ comms, 715 w/o comms)
  {
    categoryCode: 'CAT_13_ESCAPE_15',
    partNo: 'SMSG-ESC15-COM',
    description: '15-Minute Emergency Escape Set (Scott Flite) c/w Sabre Com Voice Communications',
    unit: 'Set',
    unitLandedCost: 930,
    defaultMarkUpPct: 0.3,
    sortOrder: 1,
    rule: { formulaKey: 'ESCAPE_15_COMMS', notes: 'Standard 15-min escape with comms (5)' },
  },
  {
    categoryCode: 'CAT_13_ESCAPE_15',
    partNo: 'SMSG-ESC15-STD',
    description: '15-Minute Emergency Escape Set (Scott Flite / ELSA Muster) Without Communications',
    unit: 'Set',
    unitLandedCost: 715,
    defaultMarkUpPct: 0.3,
    sortOrder: 2,
    rule: { formulaKey: 'ESCAPE_15_NOCOMMS', notes: 'POB Escape requirement (with Schedule G if enabled)' },
  },

  // 14. HP Filling Station
  {
    categoryCode: 'CAT_14_FILLING',
    partNo: 'SMSG-FILL-B2',
    description: 'Bauer 2-Point Containment High Pressure Cylinder Filling Station (300 Bar)',
    unit: 'Set',
    unitLandedCost: 14600,
    defaultMarkUpPct: 0.3,
    sortOrder: 1,
    rule: { formulaKey: 'FIXED', fixedQuantity: 1, notes: '1 HP containment filling station per rig' },
  },

  // 15. Lifeboat System
  {
    categoryCode: 'CAT_15_LIFEBOAT',
    partNo: 'SMSG-LB-MAN',
    description: 'Lifeboat Breathing Air Manifold Outlet Assembly (Per Seat Outlet, SS-316)',
    unit: 'Nos',
    unitLandedCost: 185,
    defaultMarkUpPct: 0.3,
    sortOrder: 1,
    rule: { formulaKey: 'LIFEBOAT_OUTLETS', notes: 'Calculated Total Lifeboat Outlets' },
  },
  {
    categoryCode: 'CAT_15_LIFEBOAT',
    partNo: 'SMSG-LB-BREAK',
    description: 'Lifeboat Umbilical Inlet Hose c/w Break-Away Safety Coupling & Reel',
    unit: 'Set',
    unitLandedCost: 1950,
    defaultMarkUpPct: 0.3,
    sortOrder: 2,
    rule: { formulaKey: 'LIFEBOAT_COUNT', notes: '1 umbilical + break-away coupling per active lifeboat' },
  },

  // 16. Air Quality Test Kit
  {
    categoryCode: 'CAT_16_AIR_TEST',
    partNo: 'SMSG-AQT-01',
    description: 'EN 12021 / CGA Grade-D Breathing Air Quality Test Kit c/w HP Test Connection',
    unit: 'Set',
    unitLandedCost: 2350,
    defaultMarkUpPct: 0.3,
    sortOrder: 1,
    rule: { formulaKey: 'FIXED', fixedQuantity: 1, notes: '1 test kit per installation' },
  },

  // 17. Other Accessories
  {
    categoryCode: 'CAT_17_ACCESSORIES',
    partNo: 'SMSG-ACC-SRV',
    description: 'Safety Relief Valves, HP Check Valves & Pressure Gauges Spare Kit',
    unit: 'Lot',
    unitLandedCost: 3200,
    defaultMarkUpPct: 0.3,
    sortOrder: 1,
    rule: { formulaKey: 'FIXED', fixedQuantity: 1, notes: 'Standard safety valve kit' },
  },
  {
    categoryCode: 'CAT_17_ACCESSORIES',
    partNo: 'SMSG-ACC-REEL',
    description: 'Retractable Heavy-Duty Offshore Hose Reel c/w HP Valve Box',
    unit: 'Nos',
    unitLandedCost: 1450,
    defaultMarkUpPct: 0.3,
    sortOrder: 2,
    rule: { formulaKey: 'FIXED', fixedQuantity: 2, notes: '2 deck utility hose reels' },
  },

  // 18. Engineering & Commissioning
  {
    categoryCode: 'CAT_18_SERVICES',
    partNo: 'SMSG-ENG-COMM',
    description: 'Detailed Engineering, Aramco P&ID Submittal, Pressure Testing & Offshore Commissioning',
    unit: 'Lot',
    unitLandedCost: 18500,
    defaultMarkUpPct: 0.3,
    sortOrder: 1,
    rule: { formulaKey: 'FIXED', fixedQuantity: 1, notes: 'Turnkey commissioning & Aramco dossier' },
  },

  // 19. Installation Materials (MATERIAL sheet — golden landed cost 16,802.00)
  {
    categoryCode: 'CAT_19_MATERIAL',
    partNo: 'MAT-TUBE-38',
    description: 'SS-316L Seamless Instrumentation Tubing 3/8" OD × 0.049" WT (ASTM A269)',
    unit: 'Mtr',
    unitLandedCost: 14.5,
    defaultMarkUpPct: 0.3,
    sortOrder: 1,
    rule: { formulaKey: 'MATERIAL_SCALE', fixedQuantity: 420, notes: 'Scaled with active outlets' },
  },
  {
    categoryCode: 'CAT_19_MATERIAL',
    partNo: 'MAT-TUBE-12',
    description: 'SS-316L Seamless Instrumentation Tubing 1/2" OD × 0.065" WT (ASTM A269)',
    unit: 'Mtr',
    unitLandedCost: 22.0,
    defaultMarkUpPct: 0.3,
    sortOrder: 2,
    rule: { formulaKey: 'MATERIAL_SCALE', fixedQuantity: 240, notes: 'Scaled with active outlets' },
  },
  {
    categoryCode: 'CAT_19_MATERIAL',
    partNo: 'MAT-VALVE-ISO',
    description: 'SS-316 High-Pressure Ball Isolation Valves (1/2" NPT, 6000 PSI)',
    unit: 'Nos',
    unitLandedCost: 84.0,
    defaultMarkUpPct: 0.3,
    sortOrder: 3,
    rule: { formulaKey: 'MATERIAL_SCALE', fixedQuantity: 32, notes: 'Isolation valves' },
  },
  {
    categoryCode: 'CAT_19_MATERIAL',
    partNo: 'MAT-FIT-LOT',
    description: 'SS-316 Compression Unions, Tees, Elbows, CGA Connectors & Wicon Locks Lot',
    unit: 'Lot',
    unitLandedCost: 1580.0,
    defaultMarkUpPct: 0.3,
    sortOrder: 4,
    rule: { formulaKey: 'FIXED', fixedQuantity: 1, notes: 'Fittings & connectors package' },
  },
  {
    categoryCode: 'CAT_19_MATERIAL',
    partNo: 'MAT-CLAMP-LOT',
    description: 'STAUFF Heavy-Duty Tube Clamps, SS-316 Bolts/Nuts/Washers & Cable Ties Lot',
    unit: 'Lot',
    unitLandedCost: 1164.0,
    defaultMarkUpPct: 0.3,
    sortOrder: 5,
    rule: { formulaKey: 'FIXED', fixedQuantity: 1, notes: 'Clamps & fasteners package' },
  },

  // Standalone Quote 1: COMPRESSOR (Subtotal = 68,900 -> Final = 86,366.15)
  {
    categoryCode: 'STD_COMPRESSOR',
    partNo: 'STD-CMP-ME320E',
    description: 'Breathing Air Compressor ME-320E (Electric, 300 Bar) c/w Purification',
    unit: 'Set',
    unitLandedCost: 30000,
    defaultMarkUpPct: 0,
    sortOrder: 1,
    rule: { formulaKey: 'FIXED', fixedQuantity: 1, notes: 'Golden standalone sample (1 × 30,000)' },
  },
  {
    categoryCode: 'STD_COMPRESSOR',
    partNo: 'STD-CMP-ME320D',
    description: 'Breathing Air Compressor ME-320D (Diesel Standby, 300 Bar)',
    unit: 'Set',
    unitLandedCost: 38000,
    defaultMarkUpPct: 0,
    sortOrder: 2,
    rule: { formulaKey: 'FIXED', fixedQuantity: 1, notes: 'Golden standalone sample (1 × 38,000)' },
  },
  {
    categoryCode: 'STD_COMPRESSOR',
    partNo: 'STD-CMP-ACC',
    description: 'Compressor Air Quality Test Kit & Commissioning Filter Spares',
    unit: 'Lot',
    unitLandedCost: 900,
    defaultMarkUpPct: 0,
    sortOrder: 3,
    rule: { formulaKey: 'FIXED', fixedQuantity: 1, notes: 'Completes golden 68,900 subtotal -> 86,366.15' },
  },

  // Standalone Quote 2: 30MIN SCBA SETS (Subtotal = 28,500 -> Final = 35,724.75)
  {
    categoryCode: 'STD_SCBA_30',
    partNo: 'STD-SCBA-30-COM',
    description: '30-Minute SCBA Set (Scott Propak) c/w Integrated Communications & 6.8L Cylinder',
    unit: 'Set',
    unitLandedCost: 1100,
    defaultMarkUpPct: 0,
    sortOrder: 1,
    rule: { formulaKey: 'FIXED', fixedQuantity: 15, notes: '15 × 1,100 = 16,500' },
  },
  {
    categoryCode: 'STD_SCBA_30',
    partNo: 'STD-SCBA-30-STD',
    description: '30-Minute SCBA Set (Scott Contour 120) Without Communications & 6.8L Cylinder',
    unit: 'Set',
    unitLandedCost: 800,
    defaultMarkUpPct: 0,
    sortOrder: 2,
    rule: { formulaKey: 'FIXED', fixedQuantity: 15, notes: '15 × 800 = 12,000 (Subtotal 28,500 -> 35,724.75)' },
  },

  // Standalone Quote 3: 15MIN ESCAPE (Subtotal = 55,000 -> Final = 68,942.50)
  {
    categoryCode: 'STD_ESCAPE_15',
    partNo: 'STD-ESC-15-FLITE',
    description: '15-Minute Emergency Escape Breathing Apparatus (Scott Flite 15-Min)',
    unit: 'Set',
    unitLandedCost: 550,
    defaultMarkUpPct: 0,
    sortOrder: 1,
    rule: { formulaKey: 'FIXED', fixedQuantity: 100, notes: '100 × 550 = 55,000 -> 68,942.50' },
  },
];

export const SEED_CUSTOMERS = [
  {
    companyName: 'Saudi Aramco Offshore Operations',
    contactName: 'Eng. Khalid Al-Mansour',
    email: 'khalid.mansour@aramco-offshore.example',
    phone: '+966 13 872 0115',
    address: 'Dhahran Industrial Complex, Eastern Province',
    country: 'Saudi Arabia',
  },
  {
    companyName: 'ARO Drilling Services',
    contactName: 'Capt. Tariq Al-Harbi',
    email: 't.alharbi@arodrilling.example',
    phone: '+966 13 880 4200',
    address: 'Al-Khobar Offshore Support Base',
    country: 'Saudi Arabia',
  },
  {
    companyName: 'ADNOC Offshore Marine Safety',
    contactName: 'Eng. Rashid Al-Dhaheri',
    email: 'r.aldhaheri@adnoc-offshore.example',
    phone: '+971 2 602 0000',
    address: 'Corniche Tower, Abu Dhabi',
    country: 'United Arab Emirates',
  },
];

let seeded = false;

export async function ensureDatabaseSeeded() {
  if (seeded) return;

  try {
    // 1. Singleton system settings
    const existingSettings = await db.select().from(systemSettings).limit(1);
    if (existingSettings.length === 0) {
      await db.insert(systemSettings).values({ key: 'default' }).onConflictDoNothing();
    }

    // 2. Common manifolds (13 rows)
    const [{ cmCount }] = await db
      .select({ cmCount: sql<number>`count(*)::int` })
      .from(commonManifoldLocations);
    if (cmCount === 0) {
      await db.insert(commonManifoldLocations).values(
        DEFAULT_COMMON_MANIFOLDS.map((m, idx) => ({
          location: m.location,
          quantity: m.quantity,
          outletsPerManifold: m.outletsPerManifold,
          craneLink: m.craneLink,
          sortOrder: idx + 1,
          isActive: true,
        }))
      );
    }

    // 3. Regulator rules (13 rows)
    const [{ regCount }] = await db
      .select({ regCount: sql<number>`count(*)::int` })
      .from(regulatorRules);
    if (regCount === 0) {
      await db.insert(regulatorRules).values(
        DEFAULT_REGULATOR_RULES.map((r, idx) => ({
          label: r.label,
          ruleType: r.ruleType,
          noOfReg: r.noOfReg,
          quantity: r.quantity,
          sortOrder: idx + 1,
          isActive: true,
        }))
      );
    }

    // 4. Price Categories & Items & Quantity Rules
    const [{ catCount }] = await db
      .select({ catCount: sql<number>`count(*)::int` })
      .from(priceCategories);
    if (catCount === 0) {
      const insertedCats = await db
        .insert(priceCategories)
        .values(SEED_CATEGORIES)
        .onConflictDoNothing()
        .returning();

      const catIdByCode = new Map(insertedCats.map((c) => [c.code, c.id]));

      for (const item of SEED_ITEMS) {
        const categoryId = catIdByCode.get(item.categoryCode);
        if (!categoryId) continue;

        await db
          .insert(priceItems)
          .values({
            categoryId,
            partNo: item.partNo,
            description: item.description,
            unit: item.unit,
            unitLandedCost: item.unitLandedCost,
            defaultMarkUpPct: item.defaultMarkUpPct,
            optionGroup: item.optionGroup ?? null,
            optionValue: item.optionValue ?? null,
            effectiveDate: '2017-01-01',
            isActive: true,
            sortOrder: item.sortOrder,
          })
          .onConflictDoNothing();

        await db
          .insert(quantityRules)
          .values({
            itemPartNo: item.partNo,
            formulaKey: item.rule.formulaKey,
            multiplier: item.rule.multiplier ?? 1,
            fixedQuantity: item.rule.fixedQuantity ?? 0,
            notes: item.rule.notes ?? '',
            isActive: true,
          })
          .onConflictDoNothing();
      }
    }

    // 5. Default Customer Master seed
    const [{ custCount }] = await db
      .select({ custCount: sql<number>`count(*)::int` })
      .from(customers);
    if (custCount === 0) {
      await db.insert(customers).values(SEED_CUSTOMERS);
    }

    seeded = true;
  } catch (err) {
    console.error('Database seeding encountered an error:', err);
    throw err;
  }
}
