import { createRoot } from 'react-dom/client';
import { Home } from './Home';
import { BoardScreen, Notice } from './BoardScreen';
import { PlayScreen } from './PlayScreen';
import './styles.css';

function Router() {
  const m = location.pathname.match(/^\/r\/([A-Za-z0-9]{4,12})(\/play)?\/?$/);
  if (m) {
    const id = m[1].toUpperCase();
    return m[2] ? <PlayScreen roomId={id} /> : <BoardScreen roomId={id} />;
  }
  if (location.pathname === '/' || location.pathname === '') return <Home />;
  return <Notice title="搵唔到呢頁" body="條連結可能打錯咗。" />;
}

createRoot(document.getElementById('root')!).render(<Router />);
