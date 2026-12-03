#include "dsp/circuit/RangemasterCircuit.h"
#include "dsp/circuit/ReactiveStateTransfer.h"
#include "dsp/components/EbersMoll.h"
#include "dsp/components/GummelPoon.h"
#include "dsp/core/ParameterValidation.h"

#include <algorithm>
#include <cmath>
#include <limits>

namespace rangemaster {

namespace {

struct PreparedGpContext {
    const GummelPoonParams& gp;
    const GummelPoonCoefficients& coefficients;

    static BjtEvaluation evaluate(double veb, double vcb, const void* context) noexcept {
        const auto& c = *static_cast<const PreparedGpContext*>(context);
        return evaluateGummelPoonPrepared(veb, vcb, c.gp, c.coefficients);
    }
};

struct JunctionCompanion {
    const JunctionState& previous;
    const GummelPoonParams& gp;
    const std::array<DepletionJunction, 2>& laws;
    const std::array<bool, 2>& replace;
    const NodalDkMatrices& matrices;
    double rate;
    double historyWeight;
    DiffusionTimes times;
    const std::array<double, 2>& scale;
    const GummelPoonCoefficients* gpCoefficients;

    static BjtEvaluation evaluate(double veb, double vcb, const void* context) noexcept {
        const auto& c = *static_cast<const JunctionCompanion*>(context);
        DiffusionCharge diffusion;
        const bool storage = c.times.active();
        auto out = c.gpCoefficients
            ? (storage ? evaluateGummelPoonPrepared(veb, vcb, c.gp, *c.gpCoefficients, c.times, diffusion)
                       : evaluateGummelPoonPrepared(veb, vcb, c.gp, *c.gpCoefficients))
            : (storage ? evaluateGummelPoon(veb, vcb, c.gp, c.times, diffusion)
                       : evaluateGummelPoon(veb, vcb, c.gp));
        if (!out.valid) return out;
        out.diffusionCharge = diffusion.charge;
        const double v[]{veb, vcb};
        for (unsigned k = 0; k < 2; ++k) {
            if (!c.replace[k] && c.scale[k] == 1 && (k == 0 ? c.times.forward : c.times.reverse) == 0)
                continue;
            const int index = c.matrices.junctionIndex[k];
            const double linear = index < 0 ? 0.0 : c.matrices.cVals[index];
            const double from = c.previous.voltage[k];
            const double linearDelta = linear * (v[k] - from);
            DepletionJunction::Evaluation depletion{linearDelta, linear};
            if (c.replace[k]) {
                const auto& law = c.laws[k];
                depletion = c.gpCoefficients ? law.evaluateStep(from, v[k])
                    : DepletionJunction::Evaluation{law.difference(from, v[k]), law.capacitance(v[k])};
            }
            double charge = c.scale[k] * depletion.deltaCharge - linearDelta;
            if (c.times.active()) charge += diffusion.charge[k] - c.previous.diffusionCharge[k];
            const double current = c.rate * charge - c.historyWeight * c.previous.correctionAmps[k];
            const double derivative = c.rate * (c.scale[k] * depletion.capacitance - linear + diffusion.gradient[k][k]);
            out.junctionCorrectionAmps[k] = current;
            out.f[k] -= current;
            out.df[k][k] -= derivative;
            out.df[k][1-k] -= c.rate * diffusion.gradient[k][1-k];
            out.valid = out.valid && std::isfinite(current) && std::isfinite(derivative)
                && std::isfinite(out.f[k]) && std::isfinite(out.df[k][k]) &&
                std::isfinite(out.df[k][1-k]);
        }
        return out;
    }
};

struct JunctionReanchor {
    BjtEvalFn fn;
    const void* context;
    const JunctionState& junctions;

    static BjtEvaluation evaluate(double eb, double cb, const void* context) noexcept {
        const auto& c = *static_cast<const JunctionReanchor*>(context);
        auto out = c.fn(eb, cb, c.context);
        // At fixed voltage the linear stamp carries the remaining conjugate
        // current. Retain the previous split without integrating a time step.
        out.f[0] -= c.junctions.correctionAmps[0];
        out.f[1] -= c.junctions.correctionAmps[1];
        return out;
    }
};

} // namespace

// Solve the capacitor-voltage constraints at the switching instant. Eliminating
// x from vC = DC*x + EC*u + FC*f gives a two-port algebraic BJT problem.
// No integration step, charge change, or old capacitor current is used.
bool reanchorResistance(const NodalDkMatrices& m, const CircuitParameters& params,
                        const NewtonSolver& solver, BjtEvalFn fn, const void* ctx,
                        CircuitState& s) noexcept {
    constexpr auto N = CircuitState::kMaxCaps;
    const JunctionReanchor junctionContext{fn, ctx, s.junctions};
    if (params.junctions.model != JunctionModel::Constant || params.diffusionTimes().active()) {
        fn = &JunctionReanchor::evaluate;
        ctx = &junctionContext;
        for (unsigned k = 0; k < 2; ++k) {
            if ((params.junctions.replaces(k) || params.diffusionTimes().active()) && m.junctionIndex[k] >= 0)
                s.vcLast[m.junctionIndex[k]] = s.junctions.voltage[k];
        }
    }
    double a[N][N + 3]{};
    const double u[2]{s.lastInputVolts, params.Vcc};
    for (std::size_t i = 0; i < m.numCaps; ++i) {
        for (std::size_t j = 0; j < m.numCaps; ++j) a[i][j] = m.D_C[i][j];
        a[i][m.numCaps] = s.vcLast[i] - m.E_C[i][0]*u[0] - m.E_C[i][1]*u[1];
        for (std::size_t j = 0; j < 2; ++j) a[i][m.numCaps+1+j] = m.F_C[i][j];
    }
    // At ideal pot endpoints, parallel capacitor voltages are redundant.
    // Replace the redundant voltage row with equal dv/dt (i/C) constraints.
    // A grounded capacitor has both voltage and current zero. No leakage stamp.
    const auto constrainParallel=[&](int k,int representative) {
        for(std::size_t j=0;j<m.numCaps+3;++j)a[k][j]=0;
        a[k][k]=1; a[k][representative]=-m.gC[k]/m.gC[representative];
    };
    if(params.pickup.enabled) {
        if(params.pickup.tone==0)constrainParallel(m.pickupToneIndex,m.pickupParasiticIndex);
        if(m.pickupCableIndex>=0 && params.pickup.volume==1)constrainParallel(m.pickupCableIndex,m.pickupParasiticIndex);
        if(m.pickupCableIndex>=0 && params.pickup.volume==0){
            const int k=m.pickupCableIndex;for(std::size_t j=0;j<m.numCaps+3;++j)a[k][j]=0;a[k][k]=1;
        }
    }
    for (std::size_t k = 0; k < m.numCaps; ++k) {
        std::size_t pivot = k;
        for (std::size_t i=k+1; i<m.numCaps; ++i)
            if (std::abs(a[i][k]) > std::abs(a[pivot][k])) pivot=i;
        if (!std::isfinite(a[pivot][k]) || std::abs(a[pivot][k]) < 1e-20) return false;
        for (std::size_t j=0; j<m.numCaps+3; ++j) std::swap(a[k][j], a[pivot][j]);
        const double d=a[k][k];
        for (std::size_t j=k; j<m.numCaps+3; ++j) a[k][j]/=d;
        for (std::size_t i=0; i<m.numCaps; ++i) if (i!=k) {
            const double c=a[i][k];
            for (std::size_t j=k; j<m.numCaps+3; ++j) a[i][j]-=c*a[k][j];
        }
    }
    std::array<double,2> p{};
    double f[2][2]{};
    for (std::size_t i=0; i<2; ++i) {
        p[i]=m.E_N[i][0]*u[0]+m.E_N[i][1]*u[1];
        for (std::size_t j=0; j<2; ++j) f[i][j]=m.F_N[i][j];
        for (std::size_t k=0; k<m.numCaps; ++k) {
            p[i]+=m.D_N[i][k]*a[k][m.numCaps];
            for (std::size_t j=0; j<2; ++j) f[i][j]-=m.D_N[i][k]*a[k][m.numCaps+1+j];
        }
    }
    const auto sol=solver.solve(p,f,s.vnPrev,s.vnPrev,p,fn,ctx,nullptr);
    if (!sol.converged || !sol.eval.valid) return false;
    for (std::size_t k=0; k<m.numCaps; ++k) {
        const double xConstraint=a[k][m.numCaps]-a[k][m.numCaps+1]*sol.eval.f[0]-a[k][m.numCaps+2]*sol.eval.f[1];
        // The constraint solve yields incoming history. Convert its current
        // to outgoing history, as processSampleImpl does after each solve.
        const bool inductor=static_cast<int>(k)==m.inductorIndex;
        s.icLast[k]=m.gC[k]*s.vcLast[k]+(inductor ? xConstraint : -xConstraint);
        s.x[k]=(inductor ? -1 : 1)*(m.gC[k]*s.vcLast[k]+s.icLast[k]);
        if (!std::isfinite(s.x[k]) || !std::isfinite(s.icLast[k])) return false;
    }
    s.vnPrev=sol.vn;
    s.fPrev={sol.eval.f[0], sol.eval.f[1]};
    return true;
}

namespace {

BjtEvaluation evalEmThunk(double veb, double vcb, const void* ctx) noexcept {
    const auto* p = static_cast<const EbersMollParams*>(ctx);
    return evaluateEbersMoll(veb, vcb, *p);
}

BjtEvaluation evalGpThunk(double veb, double vcb, const void* ctx) noexcept {
    const auto* p = static_cast<const GummelPoonParams*>(ctx);
    return evaluateGummelPoon(veb, vcb, *p);
}

bool solveDcOperatingPointCandidate(const CircuitParameters& params,
                                    const TransistorProfile& profile,
                                    const GummelPoonParams& effectiveGp,
                                    const NodalDkMatrices& mat,
                                    const NewtonSolver& solver,
                                    BjtEvalFn evalFn,
                                    const void* bjtCtx,
                                    bool resetDynamicStates,
                                    const CircuitState& prevState,
                                    CircuitState& outState,
                                    std::array<double, 2>& outPEqBase) noexcept {
    const bool isCal = (params.engine == EngineType::PublishedCalibratedOC44);
    const double vcc = isCal ? publishedCalibratedSet().Vcc : params.Vcc;
    const double uDc[2]{0.0, vcc};

    const std::array<double, 2> pDc{
        mat.E_N_dc[0][0] * uDc[0] + mat.E_N_dc[0][1] * uDc[1],
        mat.E_N_dc[1][0] * uDc[0] + mat.E_N_dc[1][1] * uDc[1]
    };
    if (!std::isfinite(pDc[0]) || !std::isfinite(pDc[1])) {
        return false;
    }

    const std::array<double, 2> guess{0.12, -5.0};
    const SolverResult res = solver.solve(
        pDc, mat.F_N_dc, guess, guess, pDc, evalFn, bjtCtx, nullptr);
    if (!res.converged || !res.eval.valid) {
        return false;
    }

    DcOperatingPoint op{};
    op.converged = true;
    op.veb = res.vn[0];
    op.vcb = res.vn[1];
    op.vec = res.vn[0] - res.vn[1];
    op.ib = res.eval.ib;
    op.ic = res.eval.ic;
    op.ie = res.eval.ie;
    op.powerWatts = std::abs(op.vec * op.ic) + std::abs(op.veb * op.ib);

    double probes[NodalDkMatrices::kNumProbes]{};
    for (std::size_t i = 0; i < NodalDkMatrices::kNumProbes; ++i) {
        probes[i] = mat.E_P_dc[i][0] * uDc[0] + mat.E_P_dc[i][1] * uDc[1] +
                    mat.F_P_dc[i][0] * res.eval.f[0] + mat.F_P_dc[i][1] * res.eval.f[1];
        if (!std::isfinite(probes[i])) {
            return false;
        }
    }
    op.vb = probes[0];
    op.ve = probes[1];
    op.vc = probes[2];
    op.vbInt = probes[3];
    op.veInt = probes[4];
    op.vcInt = probes[5];

    outState = prevState;
    outState.dcOp = op;

    // Compute dynamic equilibrium states xEq and consistent dynamic pEqBase = D_N * xEq + E_N * uDc
    std::array<double, CircuitState::kMaxCaps> xEq{};
    std::array<double, CircuitState::kMaxCaps> vcEq{};
    for (std::size_t k = 0; k < mat.numCaps; ++k) {
        const double vcDc = mat.E_C_dc[k][0] * uDc[0] + mat.E_C_dc[k][1] * uDc[1] +
                            mat.F_C_dc[k][0] * res.eval.f[0] + mat.F_C_dc[k][1] * res.eval.f[1];
        if (!std::isfinite(vcDc)) {
            return false;
        }
        vcEq[k] = vcDc;
        xEq[k] = (static_cast<int>(k)==mat.inductorIndex ? -1 : 1)*mat.gC[k] * vcDc;
    }

    std::array<double, 2> pEq{
        mat.E_N[0][0] * uDc[0] + mat.E_N[0][1] * uDc[1],
        mat.E_N[1][0] * uDc[0] + mat.E_N[1][1] * uDc[1]
    };
    for (std::size_t k = 0; k < mat.numCaps; ++k) {
        pEq[0] += mat.D_N[0][k] * xEq[k];
        pEq[1] += mat.D_N[1][k] * xEq[k];
    }

    // Verify dynamic equilibrium anchor satisfies pEq + F_N * f(vn_dc) - vn_dc == 0
    // (tolerance 1e-5 V accommodates float64 roundoff when MNA Rc = 7 uOhm gives cond(S_dc) ~ 1e12)
    const double gEq0 = pEq[0] + mat.F_N[0][0] * res.eval.f[0] + mat.F_N[0][1] * res.eval.f[1] - res.vn[0];
    const double gEq1 = pEq[1] + mat.F_N[1][0] * res.eval.f[0] + mat.F_N[1][1] * res.eval.f[1] - res.vn[1];
    if (!std::isfinite(gEq0) || !std::isfinite(gEq1) ||
        std::max(std::abs(gEq0), std::abs(gEq1)) > 1e-5) {
        return false;
    }
    outPEqBase = pEq;

    if (resetDynamicStates) {
        const auto times = params.diffusionTimes();
        DiffusionCharge diffusion;
        if (times.active() &&
            !evaluateGummelPoon(res.vn[0], res.vn[1], effectiveGp, times, diffusion).valid) return false;
        outState.numCaps = mat.numCaps;
        outState.x = xEq;
        outState.vcLast = vcEq;
        outState.icLast.fill(0.0);
        outState.vnPrev = res.vn;
        outState.junctions = {res.vn, {}};
        outState.junctions.diffusionCharge = diffusion.charge;
        outState.fPrev = {res.eval.f[0], res.eval.f[1]};
        outState.lastOutputVolts = 0.0;
        outState.lastInputVolts = 0.0;
    }
    (void)profile;
    return true;
}

} // namespace

void RangemasterCircuit::configureJunctions() noexcept {
    const auto& cfg = params_.junctions;
    const DepletionParameters values[]{cfg.eb, cfg.cb};
    for (unsigned k = 0; k < 2; ++k) {
        const int index = mat_.junctionIndex[k];
        const double linear = index < 0 ? 0.0 : mat_.cVals[index];
        replaceJunction_[k] = params_.gpAblation.enableJunctionCaps && cfg.replaces(k) &&
            (values[k].zeroBiasF != linear || (linear != 0 && values[k].grading != 0));
        junctionLaws_[k] = DepletionJunction(values[k]);
    }
    diffusionTimes_ = params_.diffusionTimes();
    depletionScale_ = {1, 1};
    if (!diffusionTimes_.active() || params_.storage.hypothesis != StorageHypothesis::OperatingPoint)
        return;

    // Canonical nominal Rangemaster point for this specimen. Keep this
    // reference independent of live thermal, pickup and Range settings.
    CircuitParameters nominal{};
    nominal.engine = EngineType::GummelPoonAC;
    nominal.transistor = params_.transistor;
    nominal.gpAblation = params_.gpAblation;
    const auto gp = applyGpAblation(profile_.gummelPoon, params_.gpAblation);
    const auto dc = buildDcBiasMatrices(nominal, profile_);
    const std::array<double, 2> guess{.12, -5.0};
    if (!dc.valid) return;
    auto nominalProfile = profile_;
    nominalProfile.gummelPoon = gp;
    const NewtonSolver solver(buildSolverConfigForCircuit(nominal, nominalProfile));
    const auto point = solver.solve(dc.p, dc.f, guess, guess, dc.p, &evalGpThunk, &gp, nullptr);
    if (!point.converged) return;
    DiffusionCharge diffusion;
    if (!evaluateGummelPoon(point.vn[0], point.vn[1], gp, diffusionTimes_, diffusion).valid) return;
    for (unsigned k = 0; k < 2; ++k) {
        const int index = mat_.junctionIndex[k];
        const double linear = index < 0 ? 0.0 : mat_.cVals[index];
        const double target = replaceJunction_[k] ? junctionLaws_[k].capacitance(point.vn[k]) : linear;
        if (target > 0)
            depletionScale_[k] = std::clamp(1 - diffusion.gradient[k][k] / target, 0.0, 1.0);
    }
}

JunctionProbe RangemasterCircuit::junctionProbe() const noexcept {
    JunctionProbe out{};
    out.theta = state_.junctions.theta;
    out.voltage = state_.junctions.voltage;
    const void* context = nullptr;
    const auto fn = selectEvalFn(params_, profile_, effectiveGpParams_, context);
    DiffusionCharge diffusion;
    const auto conduction = diffusionTimes_.active()
        ? evaluateGummelPoon(out.voltage[0], out.voltage[1], effectiveGpParams_, diffusionTimes_, diffusion)
        : fn(out.voltage[0], out.voltage[1], context);
    out.conductionAmps = {conduction.ib, conduction.ic, conduction.ie};
    out.diffusionCharge = state_.junctions.diffusionCharge;
    out.differential = diffusion.gradient;
    out.depletionScale = depletionScale_;
    const auto& activeMatrices = out.theta == .5 ? mat_ : eventMat_;
    double df[2][2]{};
    for (unsigned k = 0; k < 2; ++k) {
        const int index = mat_.junctionIndex[k];
        const double linear = index < 0 ? 0.0 : mat_.cVals[index];
        const double slope = replaceJunction_[k] ? junctionLaws_[k].capacitance(out.voltage[k]) : linear;
        const double depletion = replaceJunction_[k] ? junctionLaws_[k].charge(out.voltage[k]) : linear * out.voltage[k];
        out.differential[k][k] += depletionScale_[k] * slope;
        out.capacitance[k] = out.differential[k][k];
        out.charge[k] = depletionScale_[k] * depletion + diffusion.charge[k];
        out.displacementAmps[k] = (index < 0 ? 0.0 : state_.icLast[index]) + state_.junctions.correctionAmps[k];
        for (unsigned j = 0; j < 2; ++j) {
            const double residualSlope = out.differential[k][j] - (k == j ? linear : 0.0);
            df[k][j] = conduction.df[k][j] - (sampleRateHz_ / out.theta) * residualSlope;
        }
    }
    const auto& fnMatrix = activeMatrices.F_N;
    const double a = fnMatrix[0][0]*df[0][0] + fnMatrix[0][1]*df[1][0] - 1;
    const double b = fnMatrix[0][0]*df[0][1] + fnMatrix[0][1]*df[1][1];
    const double c = fnMatrix[1][0]*df[0][0] + fnMatrix[1][1]*df[1][0];
    const double d = fnMatrix[1][0]*df[0][1] + fnMatrix[1][1]*df[1][1] - 1;
    const double largestSingularValue = .5 * (std::hypot(a+d, b-c) + std::hypot(a-d, b+c));
    const double determinant = std::abs(a*d - b*c);
    out.jacobianCondition = determinant > 0 ? largestSingularValue * largestSingularValue / determinant
                                            : std::numeric_limits<double>::infinity();
    const auto& i = out.displacementAmps;
    out.totalAmps = {conduction.ib + i[0] + i[1], conduction.ic - i[1], conduction.ie + i[0]};
    return out;
}

NewtonSolverConfig buildSolverConfigForCircuit(const CircuitParameters& params,
                                               const TransistorProfile& profile,
                                               SolverProfile solverProfile) noexcept {
    NewtonSolverConfig scfg = NewtonSolverConfig::forProfile(solverProfile);
    const bool isCal = (params.engine == EngineType::PublishedCalibratedOC44);
    const bool isGP = (params.engine == EngineType::GummelPoonDC ||
                       params.engine == EngineType::GummelPoonAC);
    const double vtF = isCal ? (publishedCalibratedSet().bjt.Nf * publishedCalibratedSet().bjt.Vt)
                             : (isGP ? (profile.gummelPoon.Nf * profile.gummelPoon.Vt)
                                     : (profile.ebersMoll.Nf * profile.ebersMoll.Vt));
    const double vtR = isCal ? (publishedCalibratedSet().bjt.Nr * publishedCalibratedSet().bjt.Vt)
                             : (isGP ? (profile.gummelPoon.Nr * profile.gummelPoon.Vt)
                                     : (profile.ebersMoll.Nr * profile.ebersMoll.Vt));
    const double isVal = isCal ? publishedCalibratedSet().bjt.Is
                               : (isGP ? profile.gummelPoon.Is : profile.ebersMoll.Is);
    scfg.vtEffF = vtF;
    scfg.vtEffR = vtR;
    scfg.vCritF = vtF * std::log(std::max(1.0, vtF / (1.4142135623730951 * isVal)));
    scfg.vCritR = vtR * std::log(std::max(1.0, vtR / (1.4142135623730951 * isVal)));
    return scfg;
}

BjtEvalFn RangemasterCircuit::selectEvalFn(const CircuitParameters& params,
                                           const TransistorProfile& profile,
                                           const GummelPoonParams& effectiveGp,
                                           const void*& ctx) noexcept {
    if (params.engine == EngineType::PublishedCalibratedOC44) {
        ctx = &publishedCalibratedSet().bjt;
        return &evalEmThunk;
    }
    if (params.engine == EngineType::GummelPoonDC ||
        params.engine == EngineType::GummelPoonAC) {
        ctx = &effectiveGp;
        return &evalGpThunk;
    }
    ctx = &profile.ebersMoll;
    return &evalEmThunk;
}

void RangemasterCircuit::setSolverProfile(SolverProfile profile) noexcept {
    auto effectiveProfile = profile_;
    effectiveProfile.gummelPoon = effectiveGpParams_;
    const NewtonSolverConfig scfg = buildSolverConfigForCircuit(params_, effectiveProfile, profile);
    solver_.setConfig(scfg);
}

bool RangemasterCircuit::setThermalConfiguration(const ThermalConfiguration& config) noexcept {
    if (!prepared_) return false;
    const bool gp = params_.engine == EngineType::GummelPoonDC || params_.engine == EngineType::GummelPoonAC;
    if (!gp && config.model != ThermalModel::Reference) return false;
    GummelPoonParams transformed{};
    if (!thermalGummelPoon(profile_, config.model, config.temperatureK, config.coefficients, transformed)) return false;
    const auto effective = applyGpAblation(transformed, params_.gpAblation);
    if (config == thermal_) return true;
    if (effective == effectiveGpParams_) {
        thermal_ = config;
        return true;
    }
    // The stored charge function changes with the transformed GP parameters.
    // Start a new equilibrium; the laboratory crossfades the prepared engine.
    if (diffusionTimes_.active()) return prepare(sampleRateHz_, params_, config);
    auto profile = profile_;
    profile.gummelPoon = effective;
    const auto cfg = buildSolverConfigForCircuit(params_, profile, solver_.config().profile);
    const NewtonSolver candidateSolver(cfg);
    CircuitState next = state_;
    std::array<double, 2> equilibrium{};
    const void* ctx = nullptr;
    const auto fn = selectEvalFn(params_, profile_, effective, ctx);
    if (!solveDcOperatingPointCandidate(params_, profile_, effective, mat_, candidateSolver,
                                        fn, ctx, false, next, next, equilibrium) ||
        !reanchorResistance(mat_, params_, candidateSolver, fn, ctx, next)) return false;
    thermal_ = config;
    effectiveGpParams_ = effective;
    gpCoefficients_ = GummelPoonCoefficients(effectiveGpParams_);
    solver_.setConfig(cfg);
    state_ = next;
    pEqBase_ = equilibrium;
    eventActive_ = false;
    eventRemaining_ = 0;
    hasPrevValidP_ = false;
    return true;
}

RebiasResult RangemasterCircuit::findThermalR2(const ThermalConfiguration& config, double targetVc,
                                               double minR2, double maxR2) const noexcept {
    RebiasResult result{};
    if (!prepared_ || !std::isfinite(targetVc) || !std::isfinite(minR2) || !std::isfinite(maxR2) ||
        minR2 < 1000.0 || maxR2 > 1e7 || minR2 >= maxR2 ||
        (params_.engine != EngineType::GummelPoonDC && params_.engine != EngineType::GummelPoonAC)) return result;
    auto profile = profile_;
    if (!thermalGummelPoon(profile_, config.model, config.temperatureK, config.coefficients, profile.gummelPoon))
        return result;
    profile.gummelPoon = applyGpAblation(profile.gummelPoon, params_.gpAblation);
    const NewtonSolver solver(buildSolverConfigForCircuit(params_, profile, solver_.config().profile));
    auto params = params_;
    params.biasTrim = 1.0;
    const auto evaluate = [&](double resistance, double& residual) {
        params.R2 = resistance;
        const auto dc = buildDcBiasMatrices(params, profile);
        if (!dc.valid) return false;
        const std::array<double, 2> guess{0.12, -5.0};
        const auto sol = solver.solve(dc.p, dc.f, guess, guess, dc.p, &evalGpThunk, &profile.gummelPoon, nullptr);
        if (!sol.converged || !sol.eval.valid) return false;
        residual = dc.collectorSupply + dc.collectorCurrent[0]*sol.eval.f[0] +
                   dc.collectorCurrent[1]*sol.eval.f[1] - targetVc;
        return std::isfinite(residual);
    };

    return findSampledRebiasRoot(minR2, maxR2, targetVc, params_.Vcc, evaluate);
}

RebiasResult RangemasterCircuit::setThermalRebiased(const ThermalConfiguration& config, double targetVc,
                                                    double minR2, double maxR2) noexcept {
    auto result = findThermalR2(config, targetVc, minR2, maxR2);
    if (result.status != RebiasStatus::Success) return result;
    auto params = params_;
    params.R2 = result.effectiveR2;
    params.biasTrim = 1.0;
    if (!updateParameters(params, config, &targetVc)) return {RebiasStatus::CandidateFailed};
    result.collectorVoltage = dcOperatingPoint().vc;
    return result;
}

bool RangemasterCircuit::setEventIntegration(unsigned samples, double theta) noexcept {
    if (samples > 4096 || !std::isfinite(theta) || theta < .5 || theta > 1) return false;
    NodalDkMatrices candidate{};
    if (prepared_ && samples) {
        candidate=buildNodalDkMatrices(params_, profile_, sampleRateHz_, theta);
        if (!candidate.valid) return false;
    }
    if (eventActive_) changeHistory(false);
    if(prepared_ && samples)++alternativeMatrixBuilds_;
    eventMat_=candidate; eventLength_=samples; eventTheta_=theta; eventRemaining_=0;
    return true;
}

void RangemasterCircuit::changeHistory(bool event) noexcept {
    const auto& m=event ? eventMat_ : mat_;
    const double beta=event ? (1-eventTheta_)/eventTheta_ : 1;
    for (std::size_t k=0;k<m.numCaps;++k)
        state_.x[k]=(static_cast<int>(k)==m.inductorIndex ? -1 : 1)*
            (m.gC[k]*state_.vcLast[k]+beta*state_.icLast[k]);
    // Equilibrium anchor uses the same discretization as the active matrices.
    for (std::size_t j=0;j<2;++j) {
        pEqBase_[j]=m.E_N[j][1]*params_.Vcc;
    }
    const void* ctx=nullptr;
    auto fn=selectEvalFn(params_,profile_,effectiveGpParams_,ctx);
    const auto f=fn(state_.dcOp.veb,state_.dcOp.vcb,ctx);
    for(std::size_t j=0;j<2;++j)for(std::size_t k=0;k<m.numCaps;++k) {
        const double v=m.E_C_dc[k][1]*params_.Vcc+m.F_C_dc[k][0]*f.f[0]+m.F_C_dc[k][1]*f.f[1];
        pEqBase_[j]+=m.D_N[j][k]*(static_cast<int>(k)==m.inductorIndex ? -1 : 1)*m.gC[k]*v;
    }
    if(event)++integrationEvents_;
    eventActive_=event; hasPrevValidP_=false;
}

bool RangemasterCircuit::prepare(double sampleRateHz, const CircuitParameters& params) noexcept {
    return prepare(sampleRateHz, params, thermal_);
}

bool RangemasterCircuit::prepare(double sampleRateHz, const CircuitParameters& params,
                                 const ThermalConfiguration& thermal, const double* targetVc) noexcept {
    if (!validateCircuitParameters(params, sampleRateHz)) {
        return false;
    }

    const auto candProfile = params.nominalTransistor();
    GummelPoonParams transformed{};
    if (thermal.model != ThermalModel::Reference && params.engine != EngineType::GummelPoonDC && params.engine != EngineType::GummelPoonAC) return false;
    if (!thermalGummelPoon(candProfile, thermal.model, thermal.temperatureK, thermal.coefficients, transformed)) return false;
    const GummelPoonParams candGp = applyGpAblation(transformed, params.gpAblation);
    const NodalDkMatrices candMat = buildNodalDkMatrices(params, candProfile, sampleRateHz);
    if (!candMat.valid) {
        return false;
    }

    auto solverProfile = candProfile;
    solverProfile.gummelPoon = candGp;
    const NewtonSolverConfig candSolverCfg =
        buildSolverConfigForCircuit(params, solverProfile, solver_.config().profile);
    const NewtonSolver candSolver(candSolverCfg);

    const void* bjtCtx = nullptr;
    const BjtEvalFn evalFn = selectEvalFn(params, candProfile, candGp, bjtCtx);

    CircuitState candState{};
    std::array<double, 2> candPEqBase{0.0, 0.0};
    if (!solveDcOperatingPointCandidate(params, candProfile, candGp, candMat, candSolver,
                                        evalFn, bjtCtx, true, state_, candState, candPEqBase)) {
        return false;
    }

    NodalDkMatrices candEvent{};
    if(eventLength_) {
        candEvent=buildNodalDkMatrices(params,candProfile,sampleRateHz,eventTheta_);
        if(!candEvent.valid)return false;
    }
    if (targetVc && !(std::abs(candState.dcOp.vc - *targetVc) <= 1e-6)) return false;

    // Commit atomically only after full success
    sampleRateHz_ = sampleRateHz;
    params_ = params;
    thermal_ = thermal;
    profile_ = candProfile;
    effectiveGpParams_ = candGp;
    gpCoefficients_ = GummelPoonCoefficients(effectiveGpParams_);
    mat_ = candMat;
    configureJunctions();
    if(eventLength_)++alternativeMatrixBuilds_;
    eventMat_=candEvent; eventActive_=false; eventRemaining_=0;
    state_ = candState;
    solver_.setConfig(candSolverCfg);
    pEqBase_ = candPEqBase;
    hasPrevValidP_ = false;
    diag_.reset();
    ++matrixRebuildCount_;
    prepared_ = true;
    return true;
}

bool RangemasterCircuit::resetToDcOperatingPoint() noexcept {
    if (!prepared_ || !mat_.valid) {
        return false;
    }
    const void* bjtCtx = nullptr;
    const BjtEvalFn evalFn = selectEvalFn(params_, profile_, effectiveGpParams_, bjtCtx);
    CircuitState candState{};
    std::array<double, 2> candPEqBase{0.0, 0.0};
    if (!solveDcOperatingPointCandidate(params_, profile_, effectiveGpParams_, mat_, solver_,
                                        evalFn, bjtCtx, true, state_, candState, candPEqBase)) {
        return false;
    }
    state_ = candState;
    eventActive_=false; eventRemaining_=0;
    pEqBase_ = candPEqBase;
    hasPrevValidP_ = false;
    return true;
}

bool RangemasterCircuit::updateParameters(const CircuitParameters& newParams) noexcept {
    return updateParameters(newParams, thermal_);
}

bool RangemasterCircuit::updateParameters(const CircuitParameters& newParams,
                                          const ThermalConfiguration& thermal, const double* targetVc) noexcept {
    if (!prepared_) {
        return prepare(sampleRateHz_, newParams, thermal, targetVc);
    }
    if (!validateCircuitParameters(newParams, sampleRateHz_)) {
        return false;
    }
    if (newParams == params_ && thermal == thermal_)
        return !targetVc || std::abs(state_.dcOp.vc - *targetVc) <= 1e-6;
    if (newParams == params_ && !targetVc) {
        return setThermalConfiguration(thermal);
    }

    if (!params_.pickup.enabled && !newParams.pickup.enabled) {
        auto effective=newParams;effective.pickup=params_.pickup;
        if(effective==params_ && thermal == thermal_ && !targetVc){params_=newParams;return true;}
    }
    auto oldG=params_.pickup, newG=newParams.pickup;
    oldG.volume=newG.volume; oldG.tone=newG.tone;
    // L/C/profile changes reset; resistance automation preserves reactive state.
    const bool guitarEndpointChanged = newG.enabled && (
        ((params_.pickup.volume==0)!=(newG.volume==0)) || ((params_.pickup.volume==1)!=(newG.volume==1)) ||
        ((params_.pickup.tone==0)!=(newG.tone==0)));
    const bool structuralChanged = guitarEndpointChanged || (oldG != newG) ||
        (newParams.emitterBypassEnabled != params_.emitterBypassEnabled) ||
        ((newParams.bypassOhms == 0.0) != (params_.bypassOhms == 0.0)) ||
        (newParams.engine != params_.engine) ||
        (newParams.transistor != params_.transistor) ||
        (newParams.customTransistor != params_.customTransistor) ||
        (newParams.junctions != params_.junctions) ||
        (newParams.diffusionTimes().active() != diffusionTimes_.active()) ||
        ((newParams.diffusionTimes().active() || diffusionTimes_.active()) && newParams.storage != params_.storage) ||
        (diffusionTimes_.active() && thermal != thermal_) ||
        (newParams.gpAblation != params_.gpAblation);

    const auto candProfile = newParams.nominalTransistor();
    GummelPoonParams transformed{};
    if (thermal.model != ThermalModel::Reference && newParams.engine != EngineType::GummelPoonDC && newParams.engine != EngineType::GummelPoonAC) return false;
    if (!thermalGummelPoon(candProfile, thermal.model, thermal.temperatureK, thermal.coefficients, transformed)) return false;
    const GummelPoonParams candGp = applyGpAblation(transformed, newParams.gpAblation);
    const NodalDkMatrices candMat = buildNodalDkMatrices(newParams, candProfile, sampleRateHz_);
    if (!candMat.valid) {
        return false;
    }

    auto solverProfile = candProfile;
    solverProfile.gummelPoon = candGp;
    const NewtonSolverConfig candSolverCfg =
        buildSolverConfigForCircuit(newParams, solverProfile, solver_.config().profile);
    const NewtonSolver candSolver(candSolverCfg);

    const void* bjtCtx = nullptr;
    const BjtEvalFn evalFn = selectEvalFn(newParams, candProfile, candGp, bjtCtx);

    const bool resetDyn = structuralChanged || (candMat.numCaps != mat_.numCaps);
    NodalDkMatrices candEvent{};
    if(eventLength_) {
        candEvent=buildNodalDkMatrices(newParams,candProfile,sampleRateHz_,eventTheta_);
        if(!candEvent.valid)return false;
    }
    CircuitState candState = state_;
    if (!resetDyn) {
        for (std::size_t k = 0; k < candMat.numCaps; ++k) {
            const bool capValueChanged =
                std::abs(candMat.cVals[k] - mat_.cVals[k]) > 1e-18 * std::max(1.0, mat_.cVals[k]);
            const double icKeep = capValueChanged ? 0.0 : state_.icLast[k];
            candState.vcLast[k] = state_.vcLast[k];
            candState.icLast[k] = icKeep;
            candState.x[k] = (static_cast<int>(k)==candMat.inductorIndex ? -1 : 1)*(candMat.gC[k] * state_.vcLast[k] + icKeep);
            if (!std::isfinite(candState.x[k])) {
                return false;
            }
        }
    }

    std::array<double, 2> candPEqBase{0.0, 0.0};
    if (!solveDcOperatingPointCandidate(newParams, candProfile, candGp, candMat, candSolver,
                                        evalFn, bjtCtx, resetDyn, candState, candState, candPEqBase)) {
        return false;
    }

    const bool thermalTransaction = candGp != effectiveGpParams_ ||
        newParams.R2 != params_.R2;
    // The published calibrated netlist fixes the emitter branch, so an
    // ignored bypass resistance edit must not reanchor its dynamic states.
    if (!resetDyn && newParams.engine != EngineType::PublishedCalibratedOC44 &&
        (thermalTransaction || replaceJunction_[0] || replaceJunction_[1] || diffusionTimes_.active() || eventLength_ > 0 ||
         newParams.bypassOhms != params_.bypassOhms || (newParams.pickup.enabled && newParams.pickup != params_.pickup)) &&
        newParams.C1 == params_.C1 && newParams.C2 == params_.C2 && newParams.C3 == params_.C3 &&
        !reanchorResistance(candMat, newParams, candSolver, evalFn, bjtCtx, candState)) {
        return false;
    }

    if (targetVc && !(std::abs(candState.dcOp.vc - *targetVc) <= 1e-6)) return false;

    // Commit atomically
    const bool sameStorage = newParams.C1 == params_.C1 && newParams.C2 == params_.C2 && newParams.C3 == params_.C3;
    params_ = newParams;
    thermal_ = thermal;
    profile_ = candProfile;
    effectiveGpParams_ = candGp;
    gpCoefficients_ = GummelPoonCoefficients(effectiveGpParams_);
    mat_ = candMat;
    if (structuralChanged) configureJunctions();
    if(eventLength_)++alternativeMatrixBuilds_;
    eventMat_=candEvent; eventActive_=false;
    const bool eligible = !resetDyn && newParams.engine != EngineType::PublishedCalibratedOC44 &&
        sameStorage;
    eventRemaining_=eligible && !thermalTransaction ? eventLength_ : 0;
    state_ = candState;
    solver_.setConfig(candSolverCfg);
    pEqBase_ = candPEqBase;
    hasPrevValidP_ = false; // matrices changed: previous p/vn anchor is no longer on the same F_N/D_N
    ++matrixRebuildCount_;
    return true;
}

double RangemasterCircuit::processSampleImpl(double vinVolts, NodeProbe* probe) noexcept {
    if (probe) {
        *probe = NodeProbe{};
        probe->vin = vinVolts;
    }
    if (!prepared_ || !std::isfinite(vinVolts)) {
        if (!std::isfinite(vinVolts)) {
            ++diag_.nonFiniteEvents;
        }
        if (probe) {
            probe->vout = state_.lastOutputVolts;
        }
        return state_.lastOutputVolts;
    }

    const bool switchIntegration = (eventRemaining_ > 0) != eventActive_;
    std::array<double, CircuitState::kMaxCaps> previousX;
    std::array<double, 2> previousEquilibrium;
    const bool previousAnchor = hasPrevValidP_;
    if (switchIntegration) {
        previousX = state_.x;
        previousEquilibrium = pEqBase_;
        changeHistory(eventRemaining_ > 0);
    }
    const auto rollbackIntegration = [&] {
        if (!switchIntegration) return;
        if (eventActive_) --integrationEvents_;
        eventActive_ = !eventActive_;
        state_.x = previousX;
        pEqBase_ = previousEquilibrium;
        hasPrevValidP_ = previousAnchor;
    };
    const auto& m=eventActive_ ? eventMat_ : mat_;
    const bool isCal = (params_.engine == EngineType::PublishedCalibratedOC44);
    const double vcc = isCal ? publishedCalibratedSet().Vcc : params_.Vcc;
    const double u[2]{vinVolts, vcc};
    const std::size_t nc = m.numCaps;

    std::array<double, 2> p{
        m.E_N[0][0] * u[0] + m.E_N[0][1] * u[1],
        m.E_N[1][0] * u[0] + m.E_N[1][1] * u[1]
    };
    for (std::size_t k = 0; k < nc; ++k) {
        p[0] += m.D_N[0][k] * state_.x[k];
        p[1] += m.D_N[1][k] * state_.x[k];
    }

    const void* bjtCtx = nullptr;
    BjtEvalFn evalFn = selectEvalFn(params_, profile_, effectiveGpParams_, bjtCtx);
    const std::array<double, 2> dcGuess{state_.dcOp.veb, state_.dcOp.vcb};
    const double theta = eventActive_ ? eventTheta_ : .5;
    const JunctionCompanion companion{state_.junctions, effectiveGpParams_, junctionLaws_,
                                     replaceJunction_, m, sampleRateHz_ / theta, (1 - theta) / theta,
                                     diffusionTimes_, depletionScale_, exactOptimization_ ? &gpCoefficients_ : nullptr};
    const bool nonlinearJunction = replaceJunction_[0] || replaceJunction_[1] || diffusionTimes_.active();
    const PreparedGpContext preparedGp{effectiveGpParams_, gpCoefficients_};
    if (nonlinearJunction) {
        evalFn = &JunctionCompanion::evaluate;
        bjtCtx = &companion;
    } else if (exactOptimization_ && evalFn == &evalGpThunk) {
        evalFn = &PreparedGpContext::evaluate;
        bjtCtx = &preparedGp;
    }

    const SolverResult sol = solver_.solve(
        p, m.F_N, state_.vnPrev, dcGuess, pEqBase_,
        pPrevValid_, vnPrevValid_, hasPrevValidP_,
        evalFn, bjtCtx, &diag_, nonlinearJunction ? &state_.junctions.correctionAmps : nullptr);

    if (probe) {
        probe->residual = sol.finalResidual;
        probe->iterations = sol.iterations;
        probe->converged = sol.converged;
    }

    if (!sol.converged || !sol.eval.valid) {
        rollbackIntegration();
        // Safe hold policy: do NOT advance capacitor states; break prolonged failure streaks.
        if (diag_.currentConsecutiveFailures >= 16) {
            state_.vnPrev = dcGuess;
            hasPrevValidP_ = false;
        }
        if (probe) {
            probe->vout = state_.lastOutputVolts;
            probe->veb = state_.vnPrev[0];
            probe->vcb = state_.vnPrev[1];
        }
        return state_.lastOutputVolts;
    }

    const double f0 = sol.eval.f[0];
    const double f1 = sol.eval.f[1];

    double vout = m.E_O[0] * u[0] + m.E_O[1] * u[1] +
                  m.F_O[0] * f0 + m.F_O[1] * f1;
    for (std::size_t k = 0; k < nc; ++k) {
        vout += m.D_O[k] * state_.x[k];
    }
    if (params_.boostLinearApprox) {
        vout *= params_.effectivePotAlpha();
    }

    double probes[NodalDkMatrices::kNumProbes]{};
    if (probe) {
        for (std::size_t i = 0; i < NodalDkMatrices::kNumProbes; ++i) {
            double val = m.E_P[i][0] * u[0] + m.E_P[i][1] * u[1] +
                         m.F_P[i][0] * f0 + m.F_P[i][1] * f1;
            for (std::size_t k = 0; k < nc; ++k) {
                val += m.D_P[i][k] * state_.x[k];
            }
            probes[i] = val;
        }
    }

    std::array<double, CircuitState::kMaxCaps> vcNow{};
    std::array<double, CircuitState::kMaxCaps> xNext{};
    bool stateFinite = std::isfinite(vout);
    for (std::size_t i = 0; i < nc; ++i) {
        double xn = m.B[i][0] * u[0] + m.B[i][1] * u[1] +
                    m.C[i][0] * f0 + m.C[i][1] * f1;
        for (std::size_t j = 0; j < nc; ++j) {
            xn += m.A[i][j] * state_.x[j];
        }
        xNext[i] = xn;
        if (!std::isfinite(xn)) {
            stateFinite = false;
        }
        if (probe) {
            double vc = m.E_C[i][0] * u[0] + m.E_C[i][1] * u[1] +
                        m.F_C[i][0] * f0 + m.F_C[i][1] * f1;
            for (std::size_t j = 0; j < nc; ++j) {
                vc += m.D_C[i][j] * state_.x[j];
            }
            vcNow[i] = vc;
            if (!std::isfinite(vc)) {
                stateFinite = false;
            }
        }
    }

    if (!stateFinite) {
        rollbackIntegration();
        ++diag_.nonFiniteEvents;
        if (probe) {
            probe->vout = state_.lastOutputVolts;
            probe->converged = false;
        }
        return state_.lastOutputVolts;
    }

    for (std::size_t i = 0; i < nc; ++i) {
        const double xPrev = state_.x[i];
        if (eventActive_) {
            const double beta=(1-eventTheta_)/eventTheta_;
            const double sign=static_cast<int>(i)==m.inductorIndex ? -1 : 1;
            state_.vcLast[i]=sign*(xNext[i]+beta*xPrev)/((1+beta)*m.gC[i]);
            state_.icLast[i]=sign*(xNext[i]-xPrev)/(1+beta);
        } else if (static_cast<int>(i)==m.inductorIndex) {
            state_.vcLast[i]=-.5*(xNext[i]+xPrev)/m.gC[i];
            state_.icLast[i]=.5*(xPrev-xNext[i]);
        } else if (probe) {
            state_.icLast[i] = m.gC[i] * vcNow[i] - xPrev;
            state_.vcLast[i] = vcNow[i];
        } else {
            state_.vcLast[i] = 0.5 * (xNext[i] + xPrev) / m.gC[i];
            state_.icLast[i] = 0.5 * (xNext[i] - xPrev);
        }
        state_.x[i] = xNext[i];
    }
    if(eventActive_) { --eventRemaining_; ++dampingSamples_; }
    state_.vnPrev = sol.vn;
    state_.junctions = {sol.vn, {sol.eval.junctionCorrectionAmps[0], sol.eval.junctionCorrectionAmps[1]}, theta};
    state_.junctions.diffusionCharge = sol.eval.diffusionCharge;
    state_.fPrev = {f0, f1};
    state_.lastOutputVolts = vout;
    state_.lastInputVolts = vinVolts;

    pPrevValid_ = p;
    vnPrevValid_ = sol.vn;
    hasPrevValidP_ = true;

    if (probe) {
        probe->inputTerminalVolts=probes[6];
        probe->inputCurrentAmps=eventActive_ ? state_.icLast[0] : m.gC[0]*probes[7]-(2*m.gC[0]*state_.vcLast[0]-state_.x[0]);
        probe->inductorCurrentAmps=probes[8];
        probe->vout = vout;
        probe->vb = probes[0];
        probe->ve = probes[1];
        probe->vc = probes[2];
        probe->vbInt = probes[3];
        probe->veInt = probes[4];
        probe->vcInt = probes[5];
        probe->veb = sol.vn[0];
        probe->vcb = sol.vn[1];
        probe->ib = sol.eval.ib;
        probe->ic = sol.eval.ic;
        probe->ie = sol.eval.ie;
    }
    return vout;
}

double RangemasterCircuit::processSampleWithProbe(double vinVolts, NodeProbe& probe) noexcept {
    return processSampleImpl(vinVolts, &probe);
}

double RangemasterCircuit::processSampleVolts(double vinVolts) noexcept {
    return processSampleImpl(vinVolts, nullptr);
}

void RangemasterCircuit::processBlockVolts(const double* inVolts,
                                           double* outVolts,
                                           std::size_t numSamples) noexcept {
    for (std::size_t i = 0; i < numSamples; ++i) {
        outVolts[i] = processSampleVolts(inVolts[i]);
    }
}

} // namespace rangemaster
