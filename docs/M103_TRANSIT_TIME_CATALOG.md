# M10.3 · Procedência dos tempos de trânsito

| Família | Dado publicado | Condição | Uso nesta etapa |
| --- | --- | --- | --- |
| OC44 | `fα` 7 MHz mínimo, 15 MHz típico | Vc = −6 V, Ic = 1 mA | Escala `1/(2πfα)` de 11–23 ns para orientar a hipótese de TF |
| OC44 | Ccb típico 10,5 pF, Ceb 410 pF no catálogo usado por Holmes | Capacitâncias em condições de datasheet | Valores de referência efetivos do GP-AC |
| AC128 | `fT` 1,0 MHz mínimo, 1,5 MHz típico | Ic = −10 mA, Vce = −2 V | Escala de 106–159 ns, em corrente acima da usada no Rangemaster |
| AC128 | Capacitância de coletor típica 100 pF | Vcb = −5 V, Ie = 0 | Referência CB. Ceb permanece desconhecida |

O corte da corrente de base comum `fα` e o ganho unitário de emissor comum `fT` são grandezas distintas. As escalas recíprocas fornecem uma ordem de grandeza que também inclui o efeito de capacitâncias e das condições de polarização. As referências consultadas não forneceram TF, TR ou tempo de armazenamento identificado para os espécimes do repositório. [Folha Mullard OC44 reproduzida na tese](https://bholmesqub.github.io/DAFx19/thesis.pdf#page=186) · [Manual Mullard AC128](https://www.worldradiohistory.com/Archive-Catalogs/Suppliers/MNO/Mullard-Technical-Handbook-Book1-Part1-1974-695-pages.pdf#page=88) · [Mullard Preferred Types](https://frank.pocnet.net/other/Mullard/Mullard_PreferredTypes_ValveTubesSemiconductors_1965.pdf#page=48)

A audição usa 10 ns para OC44 #2 e 100 ns para o par AC128 #1, com TR exploratório de 300 ns. Os ensaios elétricos incluem outro OC44 com 30 ns. 100–300 ns de TR estão na faixa de sensibilidade experimental, sem procedência de medição. A varredura inclui zero, a grade completa até 10 µs de TF e até 100 µs de TR. Os valores mais altos são stress ou limites de sensibilidade e ficam fora da seleção musical. [Varredura](../artifacts/m103/characterization.json)
