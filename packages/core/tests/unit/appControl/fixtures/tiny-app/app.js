document.getElementById('greet').addEventListener('click', () => {
  const name = document.getElementById('name').value;
  const colour = document.querySelector('select').value;
  document.getElementById('out').textContent = `Hello, ${name} (${colour})`;
  console.log(`greeted ${name}`);
});
