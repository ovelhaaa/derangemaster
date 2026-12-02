# Analytical Jacobian

For accepted previous voltage (v_-), stored correction current (i_-) and time step (h), evaluate (i_{res}=[q(v)-q(v_-)-C_{lin}(v-v_-)]/(\theta h)-(1-\theta)i_-/\theta). With independent depletion laws, the two diagonal derivatives in f are offset by (-(C(v)-C_{lin})/(\theta h)). The Jacobian of the residual is (F_N[Df_{GP}-\mathrm{diag}(d i_{res}/dv)]-I). Cross derivatives from the GP model are retained.

Newton limits trial points through the existing junction limiting and step control. Its evaluator sees the same trial voltage for charge, capacitance, GP conduction and the residual. Recovery uses frozen history. When homotopy runs, the previous and DC anchor input vectors are translated by (F_N(i_{res,current}-i_{res,anchor})), using the same evaluator and shared budget. The solver verifies the translated residual before any continuation. No additional physical sample is committed during recovery.
