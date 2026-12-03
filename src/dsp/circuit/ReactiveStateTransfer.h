#pragma once

#include "dsp/circuit/CircuitMatrices.h"
#include "dsp/circuit/CircuitState.h"
#include "dsp/solver/NewtonSolver.h"

namespace rangemaster {

// Constrain storage at a switching instant and regenerate its conjugates.
bool reanchorResistance(const NodalDkMatrices& matrices, const CircuitParameters& parameters,
                        const NewtonSolver& solver, BjtEvalFn evaluate, const void* context,
                        CircuitState& state) noexcept;

} // namespace rangemaster
