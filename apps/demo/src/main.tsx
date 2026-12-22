import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.js';
import { StudyProvider } from './study.js';
import { prepareStorage } from './storage.js';
import './styles.css';

const root = createRoot(document.getElementById('root')!);

prepareStorage()
  .then((initial) =>
    root.render(
      <StrictMode>
        <StudyProvider initial={initial}>
          <App />
        </StudyProvider>
      </StrictMode>,
    ),
  )
  .catch(() =>
    root.render(
      <div className="fatal">
        <h1>The saved data could not be read</h1>
        <p>It may be damaged. Clearing it restores the sample data.</p>
        <button
          className="button primary"
          onClick={() => {
            localStorage.clear();
            location.reload();
          }}
        >
          Clear saved data
        </button>
      </div>,
    ),
  );
