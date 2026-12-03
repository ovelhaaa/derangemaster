# M10.5 · Otimizações DSP

O caminho exato calcula os dez recíprocos invariantes de GP quando os parâmetros efetivos são confirmados. Com o mesmo argumento, as fugas EB e CB podem reutilizar o `expm1Safe` e sua derivada da condução. O caminho preparado reutiliza os intermediários de difusão validados em M10.3. O companion compartilha uma avaliação de capacitância quando o extremo do integral também é o ponto do Jacobiano.

A implementação matemática identificável continua disponível com Optimization Policy **Reference**. Os caminhos usam a mesma função de condução e os mesmos critérios de domínio. A preparação DC e as sondas independentes usam a equação de referência. O seletor ABI dedicado altera a política de execução em uma fronteira de bloco e é serializado no preset Web quando explicitamente escolhido. O layout ABI v1–v7 permanece compatível.

Os hashes e contadores das 80 linhas nativas coincidiram nos dois pares e no binário do M10.4. O ganho depende da combinação. Para single coil T2/J3/S3 a mediana reduziu 4,5% em 4× e 3,9% em 8×. Classic ficou dentro da variação de medição deste host. O WASM passou de 146.817 a 147.392 bytes com Emscripten 3.1.62.

J0/S0 já evita o companion. S0 e as ablações continuam evitando a avaliação de difusão. `TF/TR = 0` qualifica o mesmo caminho sem armazenamento quando ambos estão desativados. Os FIRs continuam sendo medidos pelo ensaio de aliasing existente.
