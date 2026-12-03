# Linearização AC

Para portas de junção com tensões [Veb, Vcb] e correntes entrando em E e C, Y = −df/dv + jω∂Q/∂v. O sinal segue f = [−Ie, Ic]. A matriz diferencial carrega os dois termos cruzados de carga, sem simetrização. O modelo de pequenos sinais usa a derivada unilateral escolhida pelo avaliador quando Veb é exatamente zero.

Para terminais externos, aplica-se Yext = Y (I + R Y)⁻¹ com R = [[Re+Rb, Rb], [Rb, Rc+Rb]]. A mudança de base para emissor aterrado resulta em uma matriz de duas portas nas coordenadas VB e VC. O ganho de corrente de curto é Ycb/Ybb. Para uma carga resistiva RL, Av = −Ycb/(Ycc+1/RL) e Yin = Ybb + Ybc Av. A admitância de saída Ycc pressupõe VB AC aterrado. A transcondutância Ycb pressupõe VC AC aterrado.

A faixa numérica vai de 10 Hz a 100 MHz. O cruzamento de ganho de corrente unitário é interpolado entre amostras em escala logarítmica. As curvas são uma linearização quase-estática do transistor na polarização indicada. A interpretação em altas frequências é limitada pelos fenômenos físicos incluídos no modelo. Consulte a [qualificação no ngspice](M104_SPICE_VALIDATION.md).

No painel Compare, Rangemaster sine response executa o DSP completo com a configuração do slot. Uma janela coerente de 4.096 amostras após 8.192 amostras de aquecimento mede ganho da fundamental na saída digital direta e THD até H5, com harmônicos disponíveis abaixo de Nyquist. O módulo da impedância de entrada usa a razão das componentes fundamentais de tensão e corrente na entrada do capacitor de acoplamento. O resultado é da configuração, amplitude e taxa de amostragem indicada.
