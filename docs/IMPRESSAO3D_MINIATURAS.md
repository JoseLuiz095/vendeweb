# Miniaturas personalizadas na Oficina 3D

Na loja de impressão 3D, abra **Calculadora → Criar miniaturas 3D**. Use uma foto de frente por pessoa. Você pode criar uma peça individual ou reunir até quatro figuras na mesma base. O editor permite ajustar cabelo, óculos, barba, proporção individual e altura total em milímetros.

1. Gere o modelo e gire a prévia para verificar os detalhes.
2. Baixe o PNG para apresentar a prévia ao cliente e o STL para abrir no fatiador.
3. Clique em **Usar na calculadora** para aproveitar o modelo no orçamento. Confirme a área útil da mesa, o tempo, o peso e os suportes no fatiador.

A ferramenta mede proporções do rosto e usa uma geometria estilizada própria. Cabelo, acessórios e corpo têm formas predefinidas. O arquivo STL contém geometria monocromática.

As fotos são lidas no navegador. O navegador baixa o modelo público do MediaPipe do Google na primeira utilização conforme seu cache, sem enviar a foto. O WebAssembly vem no build do VendeWeb. Os ajustes manuais e a geração do STL continuam disponíveis se o leitor de fotos estiver inacessível.

- [MediaPipe Face Landmarker](https://github.com/google-ai-edge/mediapipe), SDK Apache-2.0, com [modelo publicado pelo Google](https://developers.google.com/edge/mediapipe/solutions/vision/face_landmarker).
- [Three.js](https://github.com/mrdoob/three.js), já utilizado no VendeWeb para leitura e visualização de STL.
