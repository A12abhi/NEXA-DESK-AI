window.NexaDeskApi = {
  async request(path, options = {}) {
    let response;
    try {
      response = await fetch(path, {
        ...options,
        headers: { 'Content-Type': 'application/json', ...options.headers },
      });
    } catch (error) {
      throw new Error('Cannot reach the API. Start the server with python backend.py.');
    }
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || `API request failed (${response.status}).`);
    return data;
  },
  listTickets() {
    return this.request('/api/tickets');
  },
  createTicket(ticket) {
    return this.request('/api/tickets', { method: 'POST', body: JSON.stringify(ticket) });
  },
  sendChat(message) {
    return this.request('/api/chat', { method: 'POST', body: JSON.stringify({ message }) });
  },
  predict(complaint) {
    return this.request('/api/predictions', { method: 'POST', body: JSON.stringify({ complaint }) });
  },
};

document.addEventListener('DOMContentLoaded', () => {
  if (window.lucide) lucide.createIcons();

  const toast = (message) => {
    const element = document.createElement('div');
    element.textContent = message;
    element.setAttribute('role', 'status');
    element.style = 'position:fixed;right:24px;bottom:24px;background:#14213d;color:#fff;padding:13px 17px;border-radius:10px;font-size:13px;z-index:5';
    document.body.append(element);
    setTimeout(() => element.remove(), 3500);
  };

  const predictionButton = document.querySelector('#predict, [data-predict]')
    || (location.pathname.endsWith('/ml-predictions.html') ? document.querySelector('[data-toast]') : null);
  document.querySelectorAll('[data-toast]').forEach((button) => {
    if (button !== predictionButton) button.addEventListener('click', () => toast(button.dataset.toast));
  });

  const ticketForm = document.querySelector('#ticket-form');
  if (ticketForm) {
    ticketForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      event.stopImmediatePropagation();
      const submit = ticketForm.querySelector('button[type="submit"]');
      const [category, impact] = ticketForm.querySelectorAll('select');
      submit.disabled = true;
      try {
        const result = await NexaDeskApi.createTicket({
          title: ticketForm.querySelector('input:not([type="file"])').value,
          description: ticketForm.querySelector('textarea').value,
          category: category.value,
          impact: impact.value,
        });
        ticketForm.reset();
        toast(`Ticket ${result.ticket.id} submitted successfully.`);
      } catch (error) {
        toast(error.message);
      } finally {
        submit.disabled = false;
      }
    }, true);
  }

  const chatForm = document.querySelector('#chat-form');
  if (chatForm) {
    chatForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      event.stopImmediatePropagation();
      const input = chatForm.querySelector('#chat-input');
      const submit = chatForm.querySelector('button[type="submit"]');
      const message = input.value.trim();
      if (!message) return;
      submit.disabled = true;
      try {
        const result = await NexaDeskApi.sendChat(message);
        const chat = document.querySelector('#chat');
        for (const [label, text] of [['You', message], ['AI assistant', result.reply]]) {
          const row = document.createElement('div');
          row.className = 'row';
          const content = document.createElement('div');
          const heading = document.createElement('b');
          heading.textContent = label;
          const body = document.createElement('div');
          body.className = 'row-sub';
          body.textContent = text;
          content.append(heading, body);
          row.append(content);
          chat.append(row);
        }
        input.value = '';
      } catch (error) {
        toast(error.message);
      } finally {
        submit.disabled = false;
      }
    }, true);
  }

  const ticketsTable = document.querySelector('.table tbody');
  if (ticketsTable && location.pathname.endsWith('/my-tickets.html')) {
    NexaDeskApi.listTickets().then(({ tickets }) => {
      if (!tickets.length) {
        ticketsTable.replaceChildren();
        const row = document.createElement('tr');
        const cell = document.createElement('td');
        cell.colSpan = 5;
        cell.textContent = 'No tickets submitted yet.';
        row.append(cell);
        ticketsTable.append(row);
        return;
      }
      ticketsTable.replaceChildren(...tickets.map((ticket) => {
        const row = document.createElement('tr');
        const details = document.createElement('td');
        const id = document.createElement('b');
        id.textContent = ticket.id;
        const title = document.createElement('div');
        title.className = 'row-sub';
        title.textContent = ticket.title;
        details.append(id, title);
        for (const value of [ticket.category, ticket.priority, 'Unassigned', ticket.status]) {
          const cell = document.createElement('td');
          cell.textContent = value;
          row.append(cell);
        }
        row.prepend(details);
        return row;
      }));
    }).catch((error) => toast(error.message));
  }

  if (predictionButton) {
    predictionButton.addEventListener('click', async (event) => {
      event.preventDefault();
      const complaintInput = document.querySelector('#complaint, [data-complaint]')
        || document.querySelector('textarea');
      if (!complaintInput) {
        toast('Complaint input was not found.');
        return;
      }
      const complaint = complaintInput.value.trim();
      if (!complaint) {
        toast('Add a complaint before analyzing.');
        return;
      }
      predictionButton.disabled = true;
      try {
        const result = await NexaDeskApi.predict(complaint);
        const pageResult = document.querySelector('#prediction-result');
        if (pageResult) {
          pageResult.classList.remove('hidden');
          document.querySelector('#prediction-category').textContent = result.category;
          document.querySelector('#prediction-priority').textContent = result.priority;
        }
        const stats = document.querySelectorAll('.stat strong');
        if (stats.length >= 3) {
          stats[0].textContent = result.category;
          stats[1].textContent = result.priority;
          stats[2].textContent = `${result.estimated_resolution_hours}h`;
        }
        toast(`Prediction returned by ${result.method}.`);
      } catch (error) {
        toast(error.message);
      } finally {
        predictionButton.disabled = false;
      }
    });
  }
});
