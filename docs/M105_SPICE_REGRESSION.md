# M10.5 · Regressão SPICE

O script `m105_spice_regression.py` executa seis casos independentes no ngspice e confronta cada um com traces nativos de referência e exatos em 192, 384 e 768 kHz. O BJT convencional serve como segunda referência, com tratamento próprio de Cj e normalização da carga. Os casos incluem OC44 #2 a 40 °C em J0/S3 e J3/S3, dois níveis de excitação, single coil, humbucker AC128 e AC128 customizado com Ceb de 95 pF, Ccb de 82 pF e BetaF igual a 90% do catálogo.

Todos os traces nativos do par foram idênticos em bytes. O erro de pico na grade comum para o burst OC44 #2 a 40 °C em J0/S3 foi 24,046 mV a 192 kHz, 9,120 mV a 384 kHz e 0,292 mV a 768 kHz. Em J3/S3 a mesma sequência foi 17,333, 9,504 e 0,680 mV. Essa discrepância frente ao simulador independente já aparece na referência matemática. [Resultados por caso e conservação de carga](../artifacts/m105/spice-regression.json)
