/**
 * Stewardship Institutionalism — Harmonized December 2026 Calculator Engine
 * Mirrors bayesian_engine.py (Healthcare Rev 5) & Study 4/5 (Retirement Rev 2)
 * plus Dec. 29, 2026 Cross-Series Harmonization (Decisions 2b, 3A, 3B).
 */

const PRESETS = {
  p1: {
    income: 115000, tier: 2, sqHh: 10600,
    workers: 100, avgWage: 115000, sqEmp: 21100,
    oopHia: 650, fedSeed: 0
  },
  p2: {
    income: 68000, tier: 1, sqHh: 11000,
    workers: 60, avgWage: 68000, sqEmp: 11800,
    oopHia: 500, fedSeed: 1000
  },
  p3: {
    income: 64000, tier: 1, sqHh: 7000,
    workers: 25, avgWage: 64000, sqEmp: 14800,
    oopHia: 450, fedSeed: 800
  },
  micro: {
    income: 50000, tier: 1, sqHh: 4200,
    workers: 10, avgWage: 50000, sqEmp: 0,
    oopHia: 450, fedSeed: 1000
  },
  ref: {
    income: 350000, tier: 3, sqHh: 13000,
    workers: 100, avgWage: 350000, sqEmp: 22500,
    oopHia: 1200, fedSeed: 0
  }
};

function progressiveHhNhc(income) {
  let tax = 0;
  if (income > 25000) tax += 0.035 * (Math.min(income, 100000) - 25000);
  if (income > 100000) tax += 0.055 * (Math.min(income, 250000) - 100000);
  if (income > 250000) tax += 0.075 * (income - 250000);
  return tax;
}

function meansTestedSeed(income) {
  if (income <= 68000) return 1000;
  if (income <= 80000) return 800;
  if (income < 100000) return 500;
  return 0;
}

function fvAnnuity(annual, r = 0.035, n = 15) {
  if (annual <= 0) return 0;
  return annual * ((Math.pow(1 + r, n) - 1) / r);
}

function computeModel(params) {
  const { income, tier, sqHh, workers, avgWage, sqEmp, joint, oopOverride, seedOverride } = params;

  const hhNhc = progressiveHhNhc(income);
  const hiaBase = Math.min(income, 250000);
  const hiaTotalPayroll = 0.025 * hiaBase;
  const workerHia = 0.40 * hiaTotalPayroll; // 1.0%

  const fedSeed = seedOverride !== undefined ? seedOverride : meansTestedSeed(income);
  const tierUpgrade = tier === 1 ? 0 : (tier === 2 ? 1800 : 4800);
  const oopFromHia = oopOverride !== undefined ? oopOverride : (tier === 1 ? 500 : (tier === 2 ? 650 : 1200));

  const hiaInflow = hiaTotalPayroll + fedSeed;
  const hiaDraws = tierUpgrade + oopFromHia;
  const hiaNetAnnual = Math.max(0, hiaInflow - hiaDraws);
  const extraCashOverHia = Math.max(0, hiaDraws - hiaInflow);

  const propHhCash = hhNhc + workerHia + extraCashOverHia;
  const hhHcSave = sqHh - propHhCash;
  const hia15Yr = fvAnnuity(hiaNetAnnual, 0.035, 15);

  // Retirement Employee Uncapped OASDI above $184,500 (6.2%)
  const retEeUncapped = Math.max(0, income - 184500) * 0.062;

  // Approximate federal statutory marginal wage bracket (2026 MFJ / single top-end check)
  let baseFedIncomeMarg = 0.12;
  if (income > 100000) baseFedIncomeMarg = 0.22;
  if (income > 200000) baseFedIncomeMarg = 0.24;
  if (income > 250000) baseFedIncomeMarg = 0.35;
  if (income > 340000) baseFedIncomeMarg = 0.37;

  let hhNhcMarg = 0;
  if (income > 25000) hhNhcMarg = 0.035;
  if (income > 100000) hhNhcMarg = 0.055;
  if (income > 250000) hhNhcMarg = 0.075;

  const medHiMarg = income > 250000 ? 0.0235 : 0.0145;
  const oasdiMarg = (income <= 184500 || joint) ? 0.062 : 0.0;
  const rawCombinedFedMarg = baseFedIncomeMarg + hhNhcMarg + medHiMarg + oasdiMarg;
  const cappedFedMarg = joint ? Math.min(0.499, rawCombinedFedMarg) : rawCombinedFedMarg;
  const eeCapTriggered = joint && rawCombinedFedMarg > 0.499;

  // Firm / Employer Math
  const firmPayroll = workers * avgWage;
  const isSmallFirm = workers <= 50;
  let firmEmpNhc = 0;
  let empCapTriggered = false;

  if (isSmallFirm) {
    const taxablePayroll = Math.max(0, firmPayroll - 250000);
    firmEmpNhc = 0.055 * taxablePayroll;
  } else {
    // Uncapped 7.0% standalone; under joint enactment, 10.0% combined new employer cap >$250k
    // steps Employer NHC from 7.0% -> 3.8% on wages above $250k per worker
    const below250 = Math.min(avgWage, 250000) * workers;
    const above250 = Math.max(0, avgWage - 250000) * workers;
    if (joint && above250 > 0) {
      firmEmpNhc = 0.070 * below250 + 0.038 * above250;
      empCapTriggered = true;
    } else {
      firmEmpNhc = 0.070 * firmPayroll;
    }
  }

  const firmEmpHia = workers * (0.015 * Math.min(avgWage, 250000));
  const firmPropHc = firmEmpNhc + firmEmpHia;
  const firmSqHc = workers * sqEmp;
  const firmHcSave = firmSqHc - firmPropHc;
  const firmRetRamp = 0.10 * firmPayroll; // Mature 2041 10% Pillar 2 employer contribution
  const firmCombinedNet = firmHcSave - firmRetRamp;

  return {
    hhNhc: Math.round(hhNhc),
    workerHia: Math.round(workerHia),
    propHhCash: Math.round(propHhCash),
    hhHcSave: Math.round(hhHcSave),
    retEeUncapped: Math.round(retEeUncapped),
    rawCombinedFedMarg,
    cappedFedMarg,
    eeCapTriggered,
    hiaNetAnnual: Math.round(hiaNetAnnual),
    hia15Yr: Math.round(hia15Yr),
    firmPayroll: Math.round(firmPayroll),
    isSmallFirm,
    firmPropHc: Math.round(firmPropHc),
    firmHcSave: Math.round(firmHcSave),
    firmRetRamp: Math.round(firmRetRamp),
    firmCombinedNet: Math.round(firmCombinedNet),
    empCapTriggered
  };
}

function fmtUsd(n, signed = false) {
  const abs = Math.abs(Math.round(n)).toLocaleString("en-US");
  if (signed) return (n >= 0 ? "+$" : "-$") + abs;
  return (n < 0 ? "-$" : "$") + abs;
}

if (typeof window !== "undefined") {
  window.addEventListener("DOMContentLoaded", () => {
    if (typeof renderMathInElement === "function") {
      renderMathInElement(document.body, {
        delimiters: [
          { left: "$$", right: "$$", display: true },
          { left: "$", right: "$", display: false }
        ],
        throwOnError: false
      });
    }

    const els = {
      income: document.getElementById("in-income"),
      tier: document.getElementById("in-tier"),
      sqHh: document.getElementById("in-sq-hh"),
      workers: document.getElementById("in-workers"),
      avgWage: document.getElementById("in-avg-wage"),
      sqEmp: document.getElementById("in-sq-emp"),
      joint: document.getElementById("in-joint"),
      lblIncome: document.getElementById("lbl-income"),
      lblSqHh: document.getElementById("lbl-sq-hh"),
      lblWorkers: document.getElementById("lbl-workers"),
      lblAvgWage: document.getElementById("lbl-avg-wage"),
      lblSqEmp: document.getElementById("lbl-sq-emp"),
      outHhNhc: document.getElementById("out-hh-nhc"),
      outHhHia: document.getElementById("out-hh-hia"),
      outHhProp: document.getElementById("out-hh-prop"),
      outHhSave: document.getElementById("out-hh-save"),
      outRetEe: document.getElementById("out-ret-ee"),
      outMargRate: document.getElementById("out-marg-rate"),
      outHiaNet: document.getElementById("out-hia-net"),
      outHia15: document.getElementById("out-hia-15"),
      outFirmPay: document.getElementById("out-firm-pay"),
      outFirmEx: document.getElementById("out-firm-ex"),
      outFirmHc: document.getElementById("out-firm-hc"),
      outFirmHcSave: document.getElementById("out-firm-hc-save"),
      outFirmRet: document.getElementById("out-firm-ret"),
      outFirmNet: document.getElementById("out-firm-net"),
      outCapNote: document.getElementById("out-cap-note")
    };

    let activePreset = "p1";

    function update() {
      const p = activePreset ? PRESETS[activePreset] : null;
      const income = Number(els.income.value);
      const tier = Number(els.tier.value);
      const sqHh = Number(els.sqHh.value);
      const workers = Number(els.workers.value);
      const avgWage = Number(els.avgWage.value);
      const sqEmp = Number(els.sqEmp.value);
      const joint = els.joint.checked;

      els.lblIncome.textContent = fmtUsd(income);
      els.lblSqHh.textContent = fmtUsd(sqHh);
      els.lblWorkers.textContent = String(workers);
      els.lblAvgWage.textContent = fmtUsd(avgWage);
      els.lblSqEmp.textContent = fmtUsd(sqEmp);

      const res = computeModel({
        income, tier, sqHh, workers, avgWage, sqEmp, joint,
        oopOverride: p ? p.oopHia : undefined,
        seedOverride: p ? p.fedSeed : undefined
      });

      els.outHhNhc.textContent = fmtUsd(res.hhNhc);
      els.outHhHia.textContent = fmtUsd(res.workerHia);
      els.outHhProp.textContent = fmtUsd(res.propHhCash);
      els.outHhSave.textContent = fmtUsd(res.hhHcSave, true) + " / yr";
      els.outHhSave.className = res.hhHcSave >= 0 ? "pos" : "neg";

      els.outRetEe.textContent = res.retEeUncapped > 0 ? "-" + fmtUsd(res.retEeUncapped) + " / yr" : "$0";
      els.outRetEe.className = res.retEeUncapped > 0 ? "neg" : "";

      const margPct = (res.cappedFedMarg * 100).toFixed(1) + "%";
      els.outMargRate.textContent = res.eeCapTriggered
        ? `${margPct} (CAPPED from ${(res.rawCombinedFedMarg * 100).toFixed(1)}%)`
        : margPct;

      els.outHiaNet.textContent = fmtUsd(res.hiaNetAnnual) + " / yr";
      els.outHia15.textContent = fmtUsd(res.hia15Yr);

      els.outFirmPay.textContent = fmtUsd(res.firmPayroll);
      els.outFirmEx.textContent = res.isSmallFirm
        ? (res.firmPayroll <= 250000 ? "Active (0.0% Employer NHC)" : "Active (-$250,000 base @ 5.5%)")
        : "Standard Large Firm (>50 wkrs, 7.0%)";
      els.outFirmHc.textContent = fmtUsd(res.firmPropHc);
      els.outFirmHcSave.textContent = fmtUsd(res.firmHcSave, true) + " / yr";
      els.outFirmHcSave.className = res.firmHcSave >= 0 ? "pos" : "neg";
      els.outFirmRet.textContent = "-" + fmtUsd(res.firmRetRamp) + " / yr";
      els.outFirmNet.textContent = fmtUsd(res.firmCombinedNet, true) + " / yr";
      els.outFirmNet.className = res.firmCombinedNet >= 0 ? "pos" : "neg";

      const notes = [];
      if (res.eeCapTriggered) notes.push("49.9% federal employee statutory marginal wage cap ACTIVATED.");
      if (res.empCapTriggered) notes.push("10.0% joint employer payroll cap above $250k ACTIVATED (Employer NHC stepped 7.0% -> 3.8%).");
      if (res.isSmallFirm && res.firmPayroll <= 250000) notes.push("First-$250k Small-Firm Shield zeros out Employer NHC completely (0.0%).");
      if (notes.length === 0) {
        notes.push(joint
          ? "Cross-Series Coordination Caps armed (49.9% federal employee marginal ceiling & 10.0% combined new employer payroll cap above $250k)."
          : "Standalone Healthcare mode (joint Retirement coordination caps toggled off).");
      }
      els.outCapNote.textContent = notes.join(" ");
    }

    document.querySelectorAll(".preset-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll(".preset-btn").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        activePreset = btn.dataset.preset;
        const p = PRESETS[activePreset];
        els.income.value = p.income;
        els.tier.value = String(p.tier);
        els.sqHh.value = p.sqHh;
        els.workers.value = p.workers;
        els.avgWage.value = p.avgWage;
        els.sqEmp.value = p.sqEmp;
        update();
      });
    });

    ["income", "tier", "sqHh", "workers", "avgWage", "sqEmp", "joint"].forEach((k) => {
      els[k].addEventListener("input", () => {
        if (k !== "joint") {
          activePreset = null;
          document.querySelectorAll(".preset-btn").forEach((b) => b.classList.remove("active"));
        }
        update();
      });
    });

    update();
  });
}

if (typeof module !== "undefined") {
  module.exports = { PRESETS, computeModel, progressiveHhNhc, fvAnnuity };
}
