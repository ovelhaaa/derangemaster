# Esquema de perfil próprio

O JSON v1 contém `profileId`, `name`, `parentProfileId`, `deviceFamily`, `supportedModels`, `units`, `parameters`, `parameterProvenance`, `notes` e, opcionalmente, `hypotheses`. O vetor usa a ordem versionada em [customTransistor.ts](../web/src/state/customTransistor.ts). Os valores persistidos são SI. A interface escala correntes, tensões, capacitâncias e tempos para unidades de bancada. Ceb e Ccb podem ser `null` para registrar uma ausência na fonte.

A versão 7 da extensão binária contém somente dados numéricos copiados por valor. Campos EM e GP permanecem distintos. Temperatura de referência e Vt continuam nominais. T, J e S são hipóteses configuráveis e entram na configuração de instrumento e no snapshot persistido.

A biblioteca guarda até 64 perfis no navegador. A lixeira restaura exclusões durante a montagem atual do painel. Um JSON importado com identidade já existente recebe um novo ID e fica como rascunho. Exportar o perfil fornece backup portátil. Os presets M10.4 e manifestos de renderização guardam o perfil inteiro por slot. Logo, excluir ou editar o item da biblioteca não altera presets, slots ou renders já definidos.
