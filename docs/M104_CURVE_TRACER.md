# Curve Tracer

Em Output, cada linha resolve simultaneamente a tensão Vec aplicada e a corrente Ib especificada. A inclinação e a resistência diferencial de saída provêm das amostras adjacentes no mesmo Ib. O painel Early desativa o mecanismo no mesmo perfil e nas mesmas condições. Vaf e Var podem ser editados em um clone. A interface reporta inclinação, sem inferir uma tensão Early de uma reta extrapolada.

Transfer e Input mantêm Vcb fixo. No modo terminal, os valores aplicados incluem as quedas em Rb, Re e Rc. O cursor apresenta os dois conjuntos de tensões. O β efetivo usa Ic/Ib com piso de 1 nA para o denominador. Valores inválidos interrompem as curvas.

ICBO impõe Ie=0 e tensão reversa CB. ICEO impõe Ib=0 e tensão reversa CE. Is, Ise e Isc aparecem como parâmetros efetivos nas varreduras térmicas. O teste de bias reporta o ponto DC do Rangemaster e o ajuste físico de R2 quando selecionado. A margem DC é o menor intervalo entre o coletor e o trilho negativo ou a fronteira Vcb=0.

As curvas C–V e Q–V especificam a junção mantida constante. A matriz completa preserva os termos cruzados. Q=0 em zero de tensão para a lei de depleção. Ancoragem de Cj0 descreve como os parâmetros da curva foram escolhidos. A hipótese S de ponto de operação usa o fator obtido pela preparação do circuito. O AC128 preserva o estado separado da difusão EB na ausência de uma capacitância linear publicada.
