const plaster = document.createElement('canvas');
plaster.width = 192;
plaster.height = 192;
const brush = plaster.getContext('2d');
if (brush) {
  const grain = brush.createImageData(192, 192);
  for (let index = 0; index < grain.data.length; index += 4) {
    const tone = Math.random() < 0.5 ? 0 : 255;
    grain.data.fill(tone, index, index + 3);
    grain.data[index + 3] = Math.random() * 9;
  }
  brush.putImageData(grain, 0, 0);
  document.getElementById('grain').style.backgroundImage = `url(${plaster.toDataURL()})`;
}
