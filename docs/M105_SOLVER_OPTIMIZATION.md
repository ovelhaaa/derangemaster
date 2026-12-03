# M10.5 · Solver

O Newton 2×2 consome a mesma avaliação conjunta de residual e Jacobiano. A otimização reduz trabalho dentro do avaliador, sem reavaliar a solução aceita no commit. Os contadores de avaliações não lineares, Jacobianos, iterações, backtracking, recuperações e falhas coincidiram nos pares. Os testes existentes cobrem evento de integração, falhas e preservação de estado.

Um preditor, Newton modificado e reutilização entre iterações alterariam decisões de linha e recuperação em condições adversas. Permanecem como hipóteses. A medição atual atribui o custo à chamada completa de processamento ou à preparação. A decomposição por avaliação e iteração usa contadores, sem duração individual dentro do Newton.
