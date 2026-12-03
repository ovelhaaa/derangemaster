# Preparação para o Virtual Circuit Workbench

Uma instância de componente num circuito futuro deve guardar um componentId próprio e um snapshot de CustomTransistorProfile. O identificador de perfil pode ser compartilhado por múltiplas instâncias. Um mesmo perfil pode conter valores nominais EM e GP distintos, e a configuração do componente escolhe a lei efetiva, a temperatura e as ablações.

O descritor existente em TypeScript associa a chave da versão a unidade, escala e classificação. O pacote numérico é independente do nome e pode ser reutilizado por outro circuito C++. As sondas já separam portas internas e externas, e o Worker recebe snapshots reproduzíveis.

No M11, selecionar o transistor no esquema pode abrir a bancada para editar um clone. Quando o usuário aplicar, o circuito hospedeiro prepara matrizes, DC e solver em um candidato e publica as sondas da revisão aceita. O editor de transistor depende do ciclo de validação, aplicação e confirmação, enquanto cada topologia mantém sua própria implementação do ciclo.
