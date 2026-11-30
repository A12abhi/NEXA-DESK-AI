document.addEventListener('DOMContentLoaded', () => {
  lucide.createIcons();
  const heroBackground = document.querySelector('#hero-background');
  const heroImages = [
    'https://images.unsplash.com/photo-1558494949-ef010cbdcc31?auto=format&fit=crop&w=2400&q=90',
    'https://images.unsplash.com/photo-1531297484001-80022131f5a1?auto=format&fit=crop&w=2400&q=90',
    'https://images.unsplash.com/photo-1451187580459-43490279c0fa?auto=format&fit=crop&w=2400&q=90',
    'https://images.unsplash.com/photo-1518770660439-4636190af475?auto=format&fit=crop&w=2400&q=90',
    'https://images.unsplash.com/photo-1563013544-824ae1b704d3?auto=format&fit=crop&w=2400&q=90',
    'https://images.unsplash.com/photo-1550751827-4bd374c3f58b?auto=format&fit=crop&w=2400&q=90'
  ];
  let heroImageIndex = 0;
  const setHeroImage = () => { heroBackground.style.backgroundImage = `url("${heroImages[heroImageIndex]}")`; heroImageIndex = (heroImageIndex + 1) % heroImages.length; };
  setHeroImage();
  setInterval(setHeroImage, 6000);
  const modal = document.querySelector('#auth-modal');
  const toast = document.querySelector('#toast');
  const showToast = (message) => {
    toast.textContent = message;
    toast.classList.remove('opacity-0', 'translate-y-4');
    setTimeout(() => toast.classList.add('opacity-0', 'translate-y-4'), 2800);
  };
  document.querySelectorAll('[data-open-auth]').forEach((button) => button.addEventListener('click', () => {
    modal.classList.remove('hidden'); modal.classList.add('flex');
  }));
  document.querySelectorAll('[data-auth-tab]').forEach((tab) => tab.addEventListener('click', () => {
    const register = tab.dataset.authTab === 'register';
    document.querySelectorAll('[data-auth-tab]').forEach((item) => item.classList.toggle('active', item === tab));
    ['name-field', 'department-field', 'confirm-field'].forEach((id) => document.querySelector(`#${id}`).classList.toggle('hidden', !register));
    document.querySelector('#auth-submit').textContent = register ? 'Create demo account' : 'Continue to workspace';
    document.querySelector('#auth-note').textContent = register ? 'Demo mode — no account is created.' : 'Demo mode — no account is created.';
  }));
  document.querySelector('[data-close-auth]').addEventListener('click', () => {
    modal.classList.add('hidden'); modal.classList.remove('flex');
  });
  modal.addEventListener('click', (event) => { if (event.target === modal) modal.classList.add('hidden'); });
  document.querySelector('#auth-form').addEventListener('submit', (event) => {
    event.preventDefault(); document.body.classList.add('authenticated'); modal.classList.add('hidden'); modal.classList.remove('flex'); document.querySelector('#features').scrollIntoView(); showToast('Welcome to your NexaDesk workspace.');
  });
  const tabs = document.querySelectorAll('.workspace-tab');
  tabs.forEach((tab) => tab.addEventListener('click', () => {
    tabs.forEach((item) => item.classList.remove('active')); tab.classList.add('active');
    document.querySelectorAll('.tab-panel').forEach((panel) => panel.classList.add('hidden'));
    document.querySelector(`#tab-${tab.dataset.tab}`).classList.remove('hidden');
  }));
  document.querySelector('#new-ticket').addEventListener('click', () => { window.location.href = 'create-ticket.html'; });
  document.querySelector('#clear-chat').addEventListener('click', () => { document.querySelector('#chat-messages').innerHTML = '<div class="chat ai"><span>AI</span><p>Conversation cleared. What can I help you troubleshoot?</p></div>'; });
  const sendChat = async () => {
    const input = document.querySelector('#chat-input');
    const value = input.value.trim(); if (!value) return;
    const messages = document.querySelector('#chat-messages');
    const userMessage = document.createElement('div');
    userMessage.className = 'chat user';
    const userText = document.createElement('p');
    userText.textContent = value;
    userMessage.append(userText);
    messages.append(userMessage);
    input.value = '';
    try {
      const { reply } = await window.NexaDeskApi.sendChat(value);
      const assistantMessage = document.createElement('div');
      assistantMessage.className = 'chat ai';
      const label = document.createElement('span');
      label.textContent = 'AI';
      const assistantText = document.createElement('p');
      assistantText.textContent = reply;
      assistantMessage.append(label, assistantText);
      messages.append(assistantMessage);
      messages.scrollTop = messages.scrollHeight;
    } catch (error) {
      showToast(error.message);
    }
  };
  document.querySelector('#send-chat').addEventListener('click', sendChat);
  document.querySelector('#chat-input').addEventListener('keydown', (event) => { if (event.key === 'Enter') sendChat(); });
  document.querySelector('#predict').addEventListener('click', async () => {
    const text = document.querySelector('#complaint').value.trim();
    if (!text) { showToast('Add a complaint before analyzing.'); return; }
    try {
      const prediction = await window.NexaDeskApi.predict(text);
      const result = document.querySelector('#prediction-result');
      const metrics = result.querySelectorAll('.metric-card strong');
      document.querySelector('#prediction-category').textContent = prediction.category;
      document.querySelector('#prediction-priority').textContent = prediction.priority;
      metrics[2].textContent = `${prediction.estimated_resolution_hours} hrs`;
      result.classList.remove('hidden');
      showToast(`Prediction returned by ${prediction.method}.`);
    } catch (error) {
      showToast(error.message);
    }
  });
  const chart = document.querySelector('#ticketChart');
  new Chart(chart, { type: 'doughnut', data: { labels: ['Resolved', 'In progress', 'Open'], datasets: [{ data: [64, 18, 18], backgroundColor: ['#34d399', '#fbbf24', '#60a5fa'], borderWidth: 0 }] }, options: { cutout: '72%', plugins: { legend: { display: false } } } });
});
