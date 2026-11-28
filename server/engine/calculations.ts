import type {
  CommonManifoldConfigRow,
  EngineeringConfig,
  ProjectInputs,
  RegulatorConfigRow,
  TechnicalCalculationResult,
} from './types.ts';

export const DEFAULT_COMMON_MANIFOLDS: CommonManifoldConfigRow[] = [
  { location: 'Drill Floor', quantity: 4, outletsPerManifold: 4, craneLink: null, isActive: true },
  { location: "Derrickman's Position", quantity: 3, outletsPerManifold: 1, craneLink: null, isActive: true },
  { location: 'Mud Pit Room', quantity: 3, outletsPerManifold: 2, craneLink: null, isActive: true },
  { location: 'Engine Room', quantity: 3, outletsPerManifold: 2, craneLink: null, isActive: true },
  { location: 'Stabbing Board', quantity: 2, outletsPerManifold: 1, craneLink: null, isActive: true },
  { location: 'Pump Room', quantity: 3, outletsPerManifold: 2, craneLink: null, isActive: true },
  { location: 'Shale Shaker Room', quantity: 4, outletsPerManifold: 1, craneLink: null, isActive: true },
  { location: 'Mud Mixing Area', quantity: 4, outletsPerManifold: 1, craneLink: null, isActive: true },
  { location: 'Radio Room', quantity: 6, outletsPerManifold: 1, craneLink: null, isActive: true },
  { location: 'Cement Room', quantity: 4, outletsPerManifold: 1, craneLink: null, isActive: true },
  { location: 'Port Crane Cabin', quantity: 2, outletsPerManifold: 1, craneLink: 'PORT', isActive: true },
  { location: 'Stbd. Crane Cabin', quantity: 2, outletsPerManifold: 1, craneLink: 'STBD', isActive: true },
  { location: 'Fwd. Crane Cabin', quantity: 2, outletsPerManifold: 1, craneLink: 'FWD', isActive: true },
];

export const DEFAULT_REGULATOR_RULES: RegulatorConfigRow[] = [
  { label: 'One Outlet Regulator for Manifolds', ruleType: 'FIXED', noOfReg: 7, quantity: 1, isActive: true },
  { label: 'One Outlet Regulator for Cranes', ruleType: 'CRANE_SUM', noOfReg: 1, quantity: 1, isActive: true },
  { label: 'Two Outlet Regulator for Manifolds', ruleType: 'FIXED', noOfReg: 2, quantity: 2, isActive: true },
  { label: 'Four Outlet Regulator for Manifolds', ruleType: 'FIXED', noOfReg: 2, quantity: 2, isActive: true },
  { label: 'Muster Station Port', ruleType: 'MUSTER_PORT', noOfReg: 0, quantity: 0, isActive: true },
  { label: 'Muster Station Stbd.', ruleType: 'MUSTER_STBD', noOfReg: 0, quantity: 0, isActive: true },
  { label: 'Muster Station Fwd.', ruleType: 'MUSTER_FWD', noOfReg: 0, quantity: 0, isActive: true },
  { label: 'Port Life Boat', ruleType: 'LB_PORT', noOfReg: 0, quantity: 0, isActive: true },
  { label: 'Stbd. Life Boat', ruleType: 'LB_STBD', noOfReg: 0, quantity: 0, isActive: true },
  { label: 'Fwd. Life Boat', ruleType: 'LB_FWD', noOfReg: 0, quantity: 0, isActive: true },
  { label: 'Muster Station Port (As per Schedule G)', ruleType: 'MUSTER_PORT_G', noOfReg: 0, quantity: 0, isActive: true },
  { label: 'Muster Station Stbd. (As per Schedule G)', ruleType: 'MUSTER_STBD_G', noOfReg: 0, quantity: 0, isActive: true },
  { label: 'Muster Station Fwd. (As per Schedule G)', ruleType: 'MUSTER_FWD_G', noOfReg: 0, quantity: 0, isActive: true },
];

export const DEFAULT_ENGINEERING_CONFIG: EngineeringConfig = {
  airConsumptionLpm: 100,
  durationMin: 60,
  minPobBasis: 100,
  cylCapacity300BarL: 15000,
  cylCapacity250BarL: 12500,
  roundUpCylinders: true,
  stdScba30WithComms: 18,
  stdScba30WithoutComms: 18,
  stdEscape15WithComms: 5,
  stdEscape15WithoutComms: 31,
  outletsPerMusterManifold: 10,
  lifeboatOutletFactor: 1,
  scheduleGPct: 0.25,
  commonManifolds: DEFAULT_COMMON_MANIFOLDS,
  regulatorRules: DEFAULT_REGULATOR_RULES,
};

export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/**
 * Pure, deterministic Saudi Aramco BA Cascade technical calculation engine.
 * Strictly server-side. Reproduces Section 5.3 and Section 10 golden values.
 */
export function runTechnicalCalculations(
  inputs: ProjectInputs,
  config: EngineeringConfig = DEFAULT_ENGINEERING_CONFIG
): TechnicalCalculationResult {
  const pob = Math.max(0, Math.floor(inputs.pob));
  const portCrane = Math.max(0, Math.floor(inputs.portCrane));
  const stbdCrane = Math.max(0, Math.floor(inputs.stbdCrane));
  const fwdCrane = Math.max(0, Math.floor(inputs.fwdCrane));

  // 1. Escape POB Requirement (P15, P16)
  const escapePob = pob;
  const escapePobScheduleG = round2(pob + pob * config.scheduleGPct);

  // 2. Lifeboat capacities (M19..M23)
  const lifeboatCapacities = (inputs.lifeboats || []).map((lb) => {
    const pobPerBoat = Math.max(0, Math.floor(lb.pobPerBoat));
    const quantity = Math.max(0, Math.floor(lb.quantity));
    return {
      name: lb.name,
      side: lb.side,
      pobPerBoat,
      quantity,
      totalCapacity: pobPerBoat * quantity,
    };
  });

  const activeLifeboatCount = lifeboatCapacities.reduce(
    (sum, lb) => sum + (lb.totalCapacity > 0 ? lb.quantity : 0),
    0
  );

  // 3. Air requirement & cylinder counts (G27..G32 / N27..N32 standardized)
  const minPobApplied = pob < config.minPobBasis;
  const pobBasis = Math.max(pob, config.minPobBasis);
  const totalAirL = round2(pobBasis * config.airConsumptionLpm * config.durationMin);

  const cylinders300BarExact =
    config.cylCapacity300BarL > 0 ? round2(totalAirL / config.cylCapacity300BarL) : 0;
  const cylinders250BarExact =
    config.cylCapacity250BarL > 0 ? round2(totalAirL / config.cylCapacity250BarL) : 0;

  const cylinders300BarRounded = config.roundUpCylinders
    ? Math.ceil(totalAirL / config.cylCapacity300BarL)
    : cylinders300BarExact;
  const cylinders250BarRounded = config.roundUpCylinders
    ? Math.ceil(totalAirL / config.cylCapacity250BarL)
    : cylinders250BarExact;

  // 4. Common manifold outlets (H36..H49)
  const activeCommonManifolds = config.commonManifolds.filter((m) => m.isActive !== false);
  const commonManifoldBreakdown = activeCommonManifolds.map((row) => {
    let outlets = row.outletsPerManifold;
    if (row.craneLink === 'PORT') outlets = portCrane;
    else if (row.craneLink === 'STBD') outlets = stbdCrane;
    else if (row.craneLink === 'FWD') outlets = fwdCrane;

    const totalOutlets = row.quantity * outlets;
    return {
      location: row.location,
      quantity: row.quantity,
      outletsPerManifold: outlets,
      totalOutlets,
    };
  });
  const commonOutlets = commonManifoldBreakdown.reduce((sum, r) => sum + r.totalOutlets, 0);

  // 5. Muster station outlets (H52..H55 & L52..L55)
  const portMusterManifolds = Math.max(0, Math.floor(inputs.portMusterManifolds));
  const stbdMusterManifolds = Math.max(0, Math.floor(inputs.stbdMusterManifolds));
  const fwdMusterManifolds = Math.max(0, Math.floor(inputs.fwdMusterManifolds));

  const musterOutletsPort = portMusterManifolds * config.outletsPerMusterManifold;
  const musterOutletsStbd = stbdMusterManifolds * config.outletsPerMusterManifold;
  const musterOutletsFwd = fwdMusterManifolds * config.outletsPerMusterManifold;
  const totalMusterOutlets = musterOutletsPort + musterOutletsStbd + musterOutletsFwd;

  const musterOutletsPortG = round2(musterOutletsPort * (1 + config.scheduleGPct));
  const musterOutletsStbdG = round2(musterOutletsStbd * (1 + config.scheduleGPct));
  const musterOutletsFwdG = round2(musterOutletsFwd * (1 + config.scheduleGPct));
  const totalMusterOutletsG = round2(
    musterOutletsPortG + musterOutletsStbdG + musterOutletsFwdG
  );

  // 6. Lifeboat outlets (B58..B60, H61 — corrected label: Total Lifeboat Outlets)
  const lbPortCap = lifeboatCapacities
    .filter((lb) => lb.side === 'PORT')
    .reduce((sum, lb) => sum + lb.totalCapacity, 0);
  const lbStbdCap = lifeboatCapacities
    .filter((lb) => lb.side === 'STBD')
    .reduce((sum, lb) => sum + lb.totalCapacity, 0);
  const lbFwdCap = lifeboatCapacities
    .filter((lb) => lb.side === 'FWD')
    .reduce((sum, lb) => sum + lb.totalCapacity, 0);

  const lifeboatOutletsPort = round2(lbPortCap * config.lifeboatOutletFactor);
  const lifeboatOutletsStbd = round2(lbStbdCap * config.lifeboatOutletFactor);
  const lifeboatOutletsFwd = round2(lbFwdCap * config.lifeboatOutletFactor);
  const totalLifeboatOutlets = round2(
    lifeboatOutletsPort + lifeboatOutletsStbd + lifeboatOutletsFwd
  );

  // 7. Regulators (K36..Q49 — corrected label: Total Regulators)
  const craneRegulators = portCrane + stbdCrane + fwdCrane;
  const activeRegRules = config.regulatorRules.filter((r) => r.isActive !== false);
  const regulatorBreakdown = activeRegRules.map((rule) => {
    let noOfReg = rule.noOfReg;
    let qty = rule.quantity;
    if (rule.ruleType === 'CRANE_SUM') {
      noOfReg = craneRegulators;
    } else if (rule.ruleType === 'MUSTER_PORT') {
      qty = portMusterManifolds;
    } else if (rule.ruleType === 'MUSTER_STBD') {
      qty = stbdMusterManifolds;
    } else if (rule.ruleType === 'MUSTER_FWD') {
      qty = fwdMusterManifolds;
    } else if (rule.ruleType === 'LB_PORT') {
      qty = lbPortCap > 0 ? 1 : 0;
    } else if (rule.ruleType === 'LB_STBD') {
      qty = lbStbdCap > 0 ? 1 : 0;
    } else if (rule.ruleType === 'LB_FWD') {
      qty = lbFwdCap > 0 ? 1 : 0;
    } else if (rule.ruleType === 'MUSTER_PORT_G') {
      qty = inputs.applyScheduleG ? Math.ceil(portMusterManifolds * config.scheduleGPct) : 0;
    } else if (rule.ruleType === 'MUSTER_STBD_G') {
      qty = inputs.applyScheduleG ? Math.ceil(stbdMusterManifolds * config.scheduleGPct) : 0;
    } else if (rule.ruleType === 'MUSTER_FWD_G') {
      qty = inputs.applyScheduleG ? Math.ceil(fwdMusterManifolds * config.scheduleGPct) : 0;
    }
    const totalRegulators = round2(noOfReg * qty);
    return {
      label: rule.label,
      noOfReg,
      quantity: qty,
      totalRegulators,
    };
  });
  const totalRegulators = round2(
    regulatorBreakdown.reduce((sum, r) => sum + r.totalRegulators, 0)
  );

  // 8. Grand Outlet Totals (H63 & L64)
  const totalOutletsExclG = round2(
    commonOutlets + totalMusterOutlets + totalLifeboatOutlets
  );
  const totalOutletsInclG = round2(
    commonOutlets + totalMusterOutletsG + totalLifeboatOutlets
  );
  const activeTotalOutlets = inputs.applyScheduleG
    ? totalOutletsInclG
    : totalOutletsExclG;

  return {
    escapePob,
    escapePobScheduleG,
    stdScba30WithComms: config.stdScba30WithComms,
    stdScba30WithoutComms: config.stdScba30WithoutComms,
    stdEscape15WithComms: config.stdEscape15WithComms,
    stdEscape15WithoutComms: config.stdEscape15WithoutComms,
    lifeboatCapacities,
    pobBasis,
    minPobApplied,
    totalAirL,
    cylinders300BarExact,
    cylinders300BarRounded,
    cylinders250BarExact,
    cylinders250BarRounded,
    commonManifoldBreakdown,
    commonOutlets,
    craneRegulators,
    regulatorBreakdown,
    totalRegulators,
    musterOutletsPort,
    musterOutletsStbd,
    musterOutletsFwd,
    totalMusterOutlets,
    musterOutletsPortG,
    musterOutletsStbdG,
    musterOutletsFwdG,
    totalMusterOutletsG,
    lifeboatOutletsPort,
    lifeboatOutletsStbd,
    lifeboatOutletsFwd,
    totalLifeboatOutlets,
    totalOutletsExclG,
    totalOutletsInclG,
    activeTotalOutlets,
    scheduleGApplied: inputs.applyScheduleG,
    activeLifeboatCount,
  };
}
