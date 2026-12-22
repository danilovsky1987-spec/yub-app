import { API_URL } from './pages-config.js';

const app = document.querySelector('#app');
const nav = document.querySelector('nav');
const session = document.querySelector('#yub-session');
let auth;
let authFunctions;
let generation = 0;

function login(message = 'Войди через личный Google-аккаунт, чтобы открыть показания и тарифы.') {
  window.yubReset();
  session.hidden = true;
  const box = document.createElement('section');
  box.className = 'yub-login';
  box.innerHTML = '<h1>🏠 Коммуналка ЮБ</h1><p></p><button class="btn" type="button">Войти через Google</button><p role="status"></p>';
  box.querySelector('p').textContent = message;
  box.querySelector('button').onclick = async () => {
    const button = box.querySelector('button');
    button.disabled = true;
    try {
      const provider = new authFunctions.GoogleAuthProvider();
      provider.setCustomParameters({prompt:'select_account'});
      await authFunctions.signInWithPopup(auth, provider);
    } catch (error) {
      box.querySelector('[role=status]').textContent = 'Не удалось войти. Повтори попытку.';
      button.disabled = false;
    }
  };
  app.append(box);
}

function showConnectionError() {
  window.yubReset();
  session.hidden = true;
  const box = document.createElement('section');
  box.className = 'yub-login';
  box.innerHTML = '<h1>Коммуналка ЮБ</h1><p>Связь с Google-таблицей сейчас недоступна.</p><button class="btn" type="button">Повторить</button>';
  box.querySelector('button').onclick = () => location.reload();
  app.append(box);
}

async function request(method, args) {
  if (!auth?.currentUser) throw new Error('Необходимо войти в приложение.');
  const idToken = await auth.currentUser.getIdToken();
  const response = await fetch(API_URL, {
    method: 'POST',
    headers: {'Content-Type':'text/plain;charset=UTF-8'},
    body: JSON.stringify({method,args,idToken}),
    cache:'no-store', redirect:'follow', credentials:'omit'
  });
  if (!response.ok) throw new Error('Сервер Google временно недоступен.');
  const result = await response.json();
  if (!result.ok) {
    const error = new Error(result.code === 'AUTH' ? 'Этот аккаунт не имеет доступа к приложению.' : (result.message || 'Не удалось выполнить запрос.'));
    error.code = result.code;
    throw error;
  }
  return result.result;
}
window.yubRPC = request;

async function init() {
  if (!API_URL) { showConnectionError(); return; }
  try {
    const bootstrap = await fetch(API_URL+'?pages=1',{cache:'no-store',credentials:'omit'});
    if (!bootstrap.ok) throw new Error('API unavailable');
    const config = await bootstrap.json();
    if (!config.ok || !config.firebase) throw new Error('API not configured');
    const sdk = await import('https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js');
    authFunctions = await import('https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js');
    auth = authFunctions.getAuth(sdk.initializeApp(config.firebase));
    document.querySelector('#yub-signout').onclick = () => authFunctions.signOut(auth);
    authFunctions.onAuthStateChanged(auth, async user => {
      const run = ++generation;
      if (!user) { login(); return; }
      window.yubReset();
      app.textContent = '⏳ Загружаю данные из таблицы…';
      try {
        const data = await request('getData',[]);
        if (run !== generation) return;
        window.yubStart(data);
        session.hidden = false;
        nav.hidden = false;
      } catch (error) {
        if (run !== generation) return;
        if (error.code === 'AUTH') {
          await authFunctions.signOut(auth);
          login('У этого аккаунта нет доступа. Войди под аккаунтом владельца.');
        } else showConnectionError();
      }
    });
  } catch (error) { showConnectionError(); }
}
init();
