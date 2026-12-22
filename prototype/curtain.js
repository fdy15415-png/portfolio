const entrance = document.getElementById('lace-entrance');
const openCurtains = document.getElementById('open-curtains');
const main = document.querySelector('main');
main.inert = true;
openCurtains.addEventListener('click', (event) => {
  const keyboard = event.detail === 0;
  entrance.classList.add('is-open');
  openCurtains.hidden = true;
  main.inert = false;
  if (keyboard) document.getElementById('skip').focus();
}, { once: true });

