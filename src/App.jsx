import { useCallback, useEffect, useRef, useState } from 'react';

const emptyScore = {
  innings: 'Match is starting',
  team: 'Waiting for the first ball',
  opponent: 'Ball-by-ball updates appear here',
  score: '0/0',
  meta: 'Scorecard loading…',
  runRate: '—',
  overs: '0.0',
  target: '—'
};

function App() {
  const [status, setStatus] = useState({ text: 'Connecting to live feed…', state: 'connecting' });
  const [token, setToken] = useState(null);
  const [teams, setTeams] = useState([]);
  const [score, setScore] = useState(emptyScore);
  const [balls, setBalls] = useState([]);
  const [deliveries, setDeliveries] = useState([]);
  const [openOver, setOpenOver] = useState({ innings: 1, over: 1 });
  const [leaders, setLeaders] = useState([]);
  const [messages, setMessages] = useState([]);
  const [activeTab, setActiveTab] = useState('feed');
  const [answer, setAnswer] = useState('Your answer will appear here.');
  const [question, setQuestion] = useState('');
  const [chatText, setChatText] = useState('');
  const lastSequence = useRef(null);
  const overKey = useRef('');
  const teamsRef = useRef(teams);
  teamsRef.current = teams;

  const note = useCallback((text, state = 'connecting') => {
    setStatus({ text, state });
  }, []);

  const api = useCallback(async (path, data) => {
    try {
      const options = data ? {
        method: 'POST',
        headers: {
          ...(token ? { authorization: `Bearer ${token}` } : {}),
          'content-type': 'application/json'
        },
        body: JSON.stringify(data)
      } : {};
      const response = await fetch(`/api/${path}`, options);
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Request failed');
      return result;
    } catch (error) {
      note(error.message, 'error');
      return null;
    }
  }, [note, token]);

  const loadLeaders = useCallback(async () => {
    const result = await api('matches/demo/leaderboard');
    if (result) setLeaders(result.leaderboard);
  }, [api]);

  useEffect(() => {
    let active = true;
    fetch('/api/matches')
      .then(response => {
        if (!response.ok) throw new Error('Could not load the match');
        return response.json();
      })
      .then(result => {
        if (active) setTeams(result.matches[0].teams);
      })
      .catch(error => {
        if (active) note(error.message, 'error');
      });
    return () => { active = false; };
  }, [note]);

  useEffect(() => {
    let stopped = false;
    let reconnectTimer;
    let wait = 1000;
    let socket;

    function receiveBall(ball) {
      if (lastSequence.current !== null && ball.seq <= lastSequence.current) return;
      lastSequence.current = ball.seq;
      setScore({
        innings: ball.innings === 1 ? '1st innings' : '2nd innings',
        team: ball.team,
        opponent: `vs ${teamsRef.current.find(team => team !== ball.team) || 'opposition'}`,
        score: `${ball.total}/${ball.wickets}`,
        meta: ball.target ? `Target ${ball.target} · ${Math.max(0, ball.target - ball.total)} to win` : 'Batting first',
        runRate: Number(ball.runRate).toFixed(2),
        overs: ball.overs,
        target: ball.target ? String(ball.target) : 'Batting first'
      });
      setBalls(current => [{ ...ball }, ...current].slice(0, 60));

      const key = [ball.cycle, ball.innings, ball.over].join(',');
      const delivery = {
        label: ball.wicket ? 'W' : ball.extra ? (ball.extra === 'wide' ? 'wd' : 'nb') : ball.runs,
        kind: ball.wicket ? 'wicket' : ball.extra ? 'extra' : ball.runs >= 4 ? 'big' : '',
        description: ball.wicket ? 'Wicket' : ball.extra || `${ball.runs} runs`
      };
      if (key !== overKey.current) {
        overKey.current = key;
        setDeliveries([delivery]);
      } else {
        setDeliveries(current => [...current, delivery]);
      }

      const done = ball.overs === '20.0' || ball.wickets >= 10 || (ball.target && ball.total >= ball.target);
      setOpenOver(!done && ball.over < 20
        ? { innings: ball.innings, over: ball.over + 1 }
        : { innings: ball.innings === 1 ? 2 : 1, over: 1 });
    }

    function connect() {
      const protocol = location.protocol === 'https:' ? 'wss' : 'ws';
      const since = lastSequence.current === null ? '' : `&since=${lastSequence.current}`;
      socket = new WebSocket(`${protocol}://${location.host}/ws?matchId=demo${since}`);
      socket.onopen = () => {
        wait = 1000;
        note('Live feed connected', 'live');
      };
      socket.onmessage = event => {
        const message = JSON.parse(event.data);
        if (message.type === 'ball') receiveBall(message);
        if (message.type === 'commentary') {
          setBalls(current => current.map(ball =>
            ball.seq === message.ballSeq ? { ...ball, commentary: message.text } : ball
          ));
        }
        if (message.type === 'chat') {
          setMessages(current => [...current, message].slice(-60));
        }
        if (message.type === 'scored') loadLeaders();
      };
      socket.onclose = () => {
        if (stopped) return;
        note('Reconnecting to live feed…', 'offline');
        reconnectTimer = setTimeout(connect, wait);
        wait = Math.min(wait * 2, 10000);
      };
      socket.onerror = () => socket.close();
    }

    connect();
    return () => {
      stopped = true;
      clearTimeout(reconnectTimer);
      socket?.close();
    };
  }, [loadLeaders, note]);

  async function submitAuth(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const action = event.nativeEvent.submitter?.value || 'login';
    const name = form.elements.name.value.trim();
    if (action === 'signup' && !name) {
      form.elements.name.setCustomValidity('Enter your name to create an account.');
      form.elements.name.reportValidity();
      return;
    }
    form.elements.name.setCustomValidity('');
    const result = await api(`auth/${action}`, {
      email: form.elements.email.value,
      password: form.elements.password.value,
      name
    });
    if (result) {
      setToken(result.token);
      form.reset();
      note(`Welcome, ${result.user.name}`, 'live');
    }
  }

  async function submitPrediction(bucket) {
    if (await api('matches/demo/predictions', { ...openOver, bucket })) {
      note(`Prediction saved for over ${openOver.over}`, 'live');
    }
  }

  async function submitChat(event) {
    event.preventDefault();
    if (await api('matches/demo/chat', { text: chatText })) setChatText('');
  }

  async function submitQuestion(event) {
    event.preventDefault();
    setAnswer('Checking the scorebook…');
    const result = await api('matches/demo/ask', { question });
    setAnswer(result ? result.answer : 'Could not answer. Check your connection and try again.');
  }

  function selectTab(tab) {
    setActiveTab(tab);
    if (tab === 'predict') loadLeaders();
  }

  return (
    <>
      <header className="topbar">
        <div className="topbar-inner">
          <a className="brand" href="/" aria-label="Krikbuzz Live home">
            <span className="brand-mark" aria-hidden="true"><span>k</span></span>
            <span>krikbuzz</span>
          </a>
          <span className="topbar-caption">The game, ball by ball</span>
        </div>
      </header>

      <main>
        <div className="page-heading">
          <div>
            <p className="eyebrow">Match centre · Demo fixture</p>
            <h1>Stay in the game.</h1>
            <p className="subheading">Live scores, sharp calls and the fans watching with you.</p>
          </div>
          <div className="connection" data-state={status.state}>
            <span className="connection-dot" aria-hidden="true"></span>
            <span role="status" aria-live="polite">{status.text}</span>
          </div>
        </div>

        <section className="scorecard" aria-label="Live match score">
          <div className="scorecard-head">
            <span className="live-badge">Live simulation</span>
            <span>Demo match · T20</span>
          </div>
          <div className="scoreline">
            <div className="team-details">
              <p className="team-label">{score.innings}</p>
              <h2>{score.team}</h2>
              <p id="opponent">{score.opponent}</p>
            </div>
            <div className="score-main">
              <p id="score">{score.score}</p>
              <p id="meta">{score.meta}</p>
            </div>
          </div>
          <div className="score-metrics" aria-label="Match statistics">
            <div className="metric"><span className="metric-label">Run rate</span><strong>{score.runRate}</strong></div>
            <div className="metric"><span className="metric-label">Overs</span><strong>{score.overs}</strong></div>
            <div className="metric"><span className="metric-label">Chase</span><strong>{score.target}</strong></div>
          </div>
          <div className="over-heading"><span>This over</span><span>Delivery-by-delivery</span></div>
          <div id="strip" aria-label={`Current over, ${deliveries.length} deliveries`}>
            {deliveries.map((delivery, index) => (
              <span key={`${overKey.current}-${index}`} className={delivery.kind} aria-label={delivery.description}>
                {delivery.label}
              </span>
            ))}
          </div>
        </section>

        <section className="account-panel" aria-label="Fan account">
          <div className="account-copy">
            <strong>Join the crowd</strong>
            <span>{token ? 'You are signed in.' : 'Sign in to predict and chat live.'}</span>
          </div>
          {!token && (
            <form id="auth" onSubmit={submitAuth}>
              <input name="name" aria-label="Your name for sign up" autoComplete="name" placeholder="Name for sign up" />
              <input name="email" type="email" aria-label="Email" autoComplete="email" placeholder="Email" required />
              <input name="password" type="password" aria-label="Password" autoComplete="current-password" placeholder="Password" required />
              <button className="button secondary" type="submit" value="login">Log in</button>
              <button className="button" type="submit" value="signup">Create account</button>
            </form>
          )}
        </section>

        <nav className="section-nav" aria-label="Match sections">
          {[
            ['feed', 'Overview'],
            ['predict', 'Predictions'],
            ['chat', 'Fan chat'],
            ['ask', 'Ask the match']
          ].map(([tab, label]) => (
            <button key={tab} type="button" aria-pressed={activeTab === tab} onClick={() => selectTab(tab)}>{label}</button>
          ))}
        </nav>

        <section id="feed" className="panel" aria-labelledby="feed-title" hidden={activeTab !== 'feed'}>
          <div className="panel-heading">
            <div><h2 id="feed-title">Ball-by-ball</h2><p>Every delivery, as it happens.</p></div>
            <span className="panel-label">Live feed</span>
          </div>
          <ul className="feed-list" aria-live="polite" aria-relevant="additions text">
            {balls.length ? balls.map(ball => (
              <li key={ball.seq} id={`b${ball.seq}`} className="ball-row">
                <span className="ball-over">{ball.over - 1}.{ball.ball}</span>
                <span className="ball-commentary">{ball.commentary}</span>
              </li>
            )) : <li className="empty-state">Loading the scorecard. The next ball is on its way.</li>}
          </ul>
        </section>

        <section id="predict" className="two-column" hidden={activeTab !== 'predict'}>
          <div className="panel">
            <div className="panel-heading">
              <div><h2>Predict the next over</h2><p>Make your call before the first ball is bowled.</p></div>
              <span className="panel-label">Play along</span>
            </div>
            <p className="helper-text">Predict innings {openOver.innings}, over {openOver.over}.</p>
            <div className="prediction-options" aria-label="Choose the runs scored in the next over">
              <button type="button" onClick={() => submitPrediction('0-5')}><strong>0–5</strong><span>A steady over</span></button>
              <button type="button" onClick={() => submitPrediction('6-10')}><strong>6–10</strong><span>Some boundaries</span></button>
              <button type="button" onClick={() => submitPrediction('11+')}><strong>11+</strong><span>Big over</span></button>
            </div>
            <p className="helper-text">One prediction per fan, per over. Picks lock when the over begins.</p>
          </div>
          <div className="panel">
            <div className="panel-heading"><div><h2>Fan leaderboard</h2><p>Points earned across the match.</p></div></div>
            <ol className="leaderboard">
              {leaders.length ? leaders.map((leader, index) => (
                <li key={`${leader.name}-${index}`}><span>{leader.name}</span><strong>{leader.points} pts</strong></li>
              )) : <li className="empty-leaderboard">No predictions yet. Be the first to play.</li>}
            </ol>
          </div>
        </section>

        <section id="chat" className="panel" aria-labelledby="chat-title" hidden={activeTab !== 'chat'}>
          <div className="panel-heading">
            <div><h2 id="chat-title">The stands</h2><p>Keep it fun. Your message reaches everyone watching.</p></div>
            <span className="panel-label">Fan chat</span>
          </div>
          <ul className="chat-list" aria-live="polite" aria-relevant="additions">
            {messages.map((message, index) => <li key={`${message.at}-${index}`}>{message.name}: {message.text}</li>)}
          </ul>
          <form id="say" onSubmit={submitChat}>
            <input aria-label="Chat message" maxLength="300" autoComplete="off" placeholder="Cheer your team on…" value={chatText} onChange={event => setChatText(event.target.value)} />
            <button className="button">Send message</button>
          </form>
        </section>

        <section id="ask" className="panel" aria-labelledby="ask-title" hidden={activeTab !== 'ask'}>
          <div className="panel-heading">
            <div><h2 id="ask-title">Ask the match</h2><p>Answers are grounded in this match’s scorebook.</p></div>
            <span className="panel-label">Scorebook assistant</span>
          </div>
          <div className="question-examples" aria-label="Example questions">
            <button type="button" onClick={() => setQuestion('Who is the top scorer?')}>Top scorer</button>
            <button type="button" onClick={() => setQuestion("What's the current score?")}>Current score</button>
            <button type="button" onClick={() => setQuestion('Who has taken the most wickets?')}>Most wickets</button>
          </div>
          <form id="q" onSubmit={submitQuestion}>
            <input aria-label="Ask a question about this match" maxLength="300" placeholder="Ask about the score, top scorer or wickets…" value={question} onChange={event => setQuestion(event.target.value)} />
            <button className="button">Ask</button>
          </form>
          <p className="answer-box" aria-live="polite">{answer}</p>
        </section>

        <footer>Demo match powered by a ball simulator · Scores are illustrative, not a real-world fixture.</footer>
      </main>
    </>
  );
}

export default App;
