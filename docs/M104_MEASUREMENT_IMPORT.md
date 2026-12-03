# Importação de medições

O JSON de medição usa schemaVersion 1, experiment, metric, xUnit, yUnit, conditions e points [{x,y}]. Em CSV, a primeira linha contém o objeto JSON com os mesmos metadados, a segunda é `x,y`, e as demais contêm pares numéricos. Vírgula separa colunas e ponto separa decimais. Limites de leitura são 2 MB e 4.096 amostras. A exportação do original devolve o texto importado.

Selecione a série de referência e confirme a equivalência das condições de teste. O instrumento exige coincidência explícita de experimento, métrica e unidades. Sobreposição, resíduo assinado, erro absoluto e erro relativo usam interpolação linear somente entre amostras válidas adjacentes. O denominador relativo deve superar 10⁻⁹ nas unidades exibidas. O formulário de espécime físico exporta identificação, família, fabricante, temperatura, instrumentos, correntes, tensões, fixture e notas.

Um ajuste posterior deve partir de parâmetros identificáveis. Por exemplo, Vaf pode ser estudado a partir de inclinações em região ativa obtidas com Ib controlada. Correntes de fuga e emissões precisam de múltiplas polarizações e temperaturas para reduzir a correlação. A bancada atual oferece resíduos para esse estudo. O ajuste automático ficou fora desta entrega.
