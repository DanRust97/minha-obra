# Minha Obra

App simples para acompanhar uma obra residencial pelo celular: quanto foi **previsto**, **planejado** e **executado**, avanço físico × financeiro, semáforo de prazo e custo, folha da equipe com carteira assinada, comparativo de orçamentos, notas fiscais com foto, diário de obra e lançamento rápido por texto ou voz.

- **Os dados ficam só no aparelho** (IndexedDB). Nada é enviado para servidor nenhum.
- Backup em arquivo .zip com as fotos (para o app Arquivos ou WhatsApp) e exportação para Excel. Backups .json antigos continuam abrindo.
- Funciona sem internet depois de instalado.

## Como instalar no iPhone

1. Abra o link no **Safari**.
2. Toque nos três pontinhos (···), depois em **Compartilhar** e em **Adicionar à Tela de Início**.
3. Abra sempre pelo ícone **Minha Obra**.

## Tecnologia

HTML, CSS e JavaScript puros, sem etapa de build. Gráficos com [Chart.js](https://www.chartjs.org/), planilha com [SheetJS](https://sheetjs.com/), backup .zip com [fflate](https://github.com/101arrowz/fflate) (licença MIT), ícones [Lucide](https://lucide.dev/) (licença ISC).
