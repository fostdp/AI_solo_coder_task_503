let gameId = null;
let currentEvent = null;
let stars = [];
let animationId = null;
let shipX = 300;
let shipY = 200;
let currentChallenge = null;

const PLOT_INFO = {
    exploration: { name: '探索', icon: '🔭' },
    trade: { name: '贸易', icon: '💰' },
    heroism: { name: '英勇', icon: '🦸' },
    cold: { name: '冷漠', icon: '❄️' },
    rescue: { name: '救援', icon: '🚑' },
    diplomacy: { name: '外交', icon: '🤝' },
    authoritarian: { name: '专制', icon: '👑' },
    democratic: { name: '民主', icon: '🗳️' },
    contact: { name: '接触', icon: '👽' },
    discovery: { name: '发现', icon: '✨' }
};

document.addEventListener('DOMContentLoaded', () => {
    document.getElementById('startBtn').addEventListener('click', startNormalGame);
    document.getElementById('challengeBtn').addEventListener('click', loadChallenge);
    document.getElementById('startChallengeBtn').addEventListener('click', startChallengeGame);
    document.getElementById('nextDayBtn').addEventListener('click', nextDay);
    document.getElementById('eventBtn').addEventListener('click', triggerEvent);
    document.getElementById('messageBtn').addEventListener('click', closeMessage);
    document.getElementById('restartBtn').addEventListener('click', restartGame);
    document.getElementById('backToMenuBtn').addEventListener('click', goToMenu);
    checkExistingGame();
});

async function loadChallenge() {
    try {
        const response = await fetch('/api/challenge/current');
        const data = await response.json();
        currentChallenge = data.challenge;
        
        document.getElementById('challengeName').textContent = currentChallenge.name;
        document.getElementById('challengeDesc').textContent = currentChallenge.description;
        
        const statsEl = document.getElementById('challengeStats');
        const state = currentChallenge.initialState;
        statsEl.innerHTML = `
            <span class="challenge-stat">💨 ${state.oxygen}%</span>
            <span class="challenge-stat">🍎 ${state.food}%</span>
            <span class="challenge-stat">⚡ ${state.energy}%</span>
            <span class="challenge-stat">👥 ${state.crew}人</span>
            <span class="challenge-stat">😊 ${state.morale}%</span>
            <span class="challenge-stat">💰 ${state.credits}</span>
        `;
        
        const leaderboardEl = document.getElementById('leaderboard');
        if (data.leaderboard.length === 0) {
            leaderboardEl.innerHTML = '<p style="color:#888;text-align:center;">暂无记录</p>';
        } else {
            leaderboardEl.innerHTML = data.leaderboard.map((entry, index) => `
                <div class="leaderboard-item">
                    <span class="leaderboard-rank">#${index + 1}</span>
                    <span>生存 ${entry.day} 天</span>
                    <span class="leaderboard-score">${entry.score} 分</span>
                </div>
            `).join('');
        }
        
        document.getElementById('challengeInfo').style.display = 'block';
    } catch (error) {
        console.error('Error loading challenge:', error);
        alert('加载挑战失败');
    }
}

async function checkExistingGame() {
    const savedGameId = localStorage.getItem('starship_game_id');
    if (savedGameId) {
        try {
            const response = await fetch(`/api/game/${savedGameId}`);
            if (response.ok) {
                const game = await response.json();
                if (!game.is_game_over) {
                    gameId = game.id;
                    document.getElementById('startScreen').style.display = 'none';
                    document.getElementById('gameContainer').style.display = 'block';
                    updateUI(game);
                    initStarmap();
                    animateStarmap();
                }
            }
        } catch (error) {
            console.log('No existing game found');
        }
    }
}

async function startNormalGame() {
    await startGame({ mode: 'normal', challenge: false });
}

async function startChallengeGame() {
    await startGame({ mode: 'challenge', challenge: true });
}

async function startGame(options) {
    try {
        const response = await fetch('/api/game/new', { 
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(options)
        });
        const game = await response.json();
        gameId = game.id;
        localStorage.setItem('starship_game_id', gameId);
        document.getElementById('startScreen').style.display = 'none';
        document.getElementById('gameContainer').style.display = 'block';
        
        const modeEl = document.getElementById('gameMode');
        if (game.challengeId) {
            modeEl.textContent = '挑战模式';
            modeEl.style.display = 'inline-block';
        } else {
            modeEl.style.display = 'none';
        }
        
        updateUI(game);
        initStarmap();
        animateStarmap();
    } catch (error) {
        console.error('Error starting game:', error);
        alert('游戏启动失败');
    }
}

async function restartGame() {
    if (animationId) {
        cancelAnimationFrame(animationId);
    }
    localStorage.removeItem('starship_game_id');
    gameId = null;
    currentEvent = null;
    document.getElementById('gameoverModal').style.display = 'none';
    document.getElementById('gameContainer').style.display = 'none';
    document.getElementById('startScreen').style.display = 'flex';
    document.getElementById('challengeInfo').style.display = 'none';
}

function goToMenu() {
    restartGame();
}

async function nextDay() {
    if (!gameId) return;
    try {
        const response = await fetch(`/api/game/${gameId}/advance`, { method: 'POST' });
        const data = await response.json();
        updateUI(data.game);
        
        const consumption = data.consumption;
        let msg = `消耗：氧气 -${consumption.oxygen}%，食物 -${consumption.food}%，能源 -${consumption.energy}%`;
        if (consumption.morale !== 0) {
            msg += `，士气 ${consumption.morale > 0 ? '+' : ''}${consumption.morale}`;
        }
        showMessage(msg);
        
        if (data.game.is_game_over) {
            localStorage.removeItem('starship_game_id');
            showGameOver(data.game);
        }
    } catch (error) {
        console.error('Error advancing day:', error);
    }
}

async function triggerEvent() {
    if (!gameId) return;
    try {
        const response = await fetch(`/api/game/${gameId}/event`, { method: 'POST' });
        const data = await response.json();
        currentEvent = data.event;
        showEventModal(currentEvent);
    } catch (error) {
        console.error('Error triggering event:', error);
    }
}

function showEventModal(event) {
    const icons = {
        'explore_planet': '🌍',
        'trading_station': '🏪',
        'asteroid_field': '☄️',
        'repair_ship': '🔧',
        'rescue_signal': '📡',
        'supply_drop': '📦',
        'solar_flare': '☀️',
        'space_station': '🛸',
        'crew_conflict': '😤',
        'alien_contact': '👽',
        'celebration': '🎉',
        'sick_crew': '🤒'
    };
    document.getElementById('eventIcon').textContent = icons[event.id] || '🌟';
    document.getElementById('eventTitle').textContent = event.title;
    document.getElementById('eventDescription').textContent = event.description;
    const choicesContainer = document.getElementById('eventChoices');
    choicesContainer.innerHTML = '';
    event.choices.forEach((choice, index) => {
        const btn = document.createElement('button');
        btn.className = 'choice-btn';
        btn.textContent = choice.text;
        btn.onclick = () => makeChoice(index);
        choicesContainer.appendChild(btn);
    });
    document.getElementById('eventModal').style.display = 'flex';
}

async function makeChoice(choiceIndex) {
    if (!gameId || !currentEvent) return;
    try {
        document.getElementById('eventModal').style.display = 'none';
        const response = await fetch(`/api/game/${gameId}/choice`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ eventId: currentEvent.id, choice: choiceIndex })
        });
        const data = await response.json();
        updateUI(data.game);
        showMessage(data.result);
        if (data.game.is_game_over) {
            localStorage.removeItem('starship_game_id');
            showGameOver(data.game);
        }
    } catch (error) {
        console.error('Error making choice:', error);
    }
}

function showMessage(text) {
    document.getElementById('messageText').textContent = text;
    document.getElementById('messageModal').style.display = 'flex';
}

function closeMessage() {
    document.getElementById('messageModal').style.display = 'none';
}

function showGameOver(game) {
    if (animationId) {
        cancelAnimationFrame(animationId);
    }
    
    const modal = document.getElementById('gameoverModal');
    const ending = game.ending || { icon: '💀', title: '任务失败', description: '飞船资源耗尽，任务失败', type: 'failure' };
    
    document.getElementById('endingIcon').textContent = ending.icon;
    document.getElementById('endingTitle').textContent = ending.title;
    document.getElementById('endingDesc').textContent = ending.description;
    document.getElementById('finalDays').textContent = game.day;
    
    const scoreEl = document.getElementById('finalScore');
    if (game.challengeId) {
        const score = game.day * 100 + game.credits;
        document.getElementById('scoreValue').textContent = score;
        scoreEl.style.display = 'block';
    } else {
        scoreEl.style.display = 'none';
    }
    
    if (ending.type === 'success') {
        modal.querySelector('.gameover-content').classList.add('success-ending');
    } else {
        modal.querySelector('.gameover-content').classList.remove('success-ending');
    }
    
    modal.style.display = 'flex';
}

function updateUI(game) {
    document.getElementById('dayValue').textContent = game.day;
    document.getElementById('creditsValue').textContent = game.credits;
    
    document.getElementById('oxygenValue').textContent = game.oxygen + '%';
    document.getElementById('oxygenFill').style.width = game.oxygen + '%';
    
    document.getElementById('foodValue').textContent = game.food + '%';
    document.getElementById('foodFill').style.width = game.food + '%';
    
    document.getElementById('energyValue').textContent = game.energy + '%';
    document.getElementById('energyFill').style.width = game.energy + '%';
    
    document.getElementById('moraleValue').textContent = game.morale + '%';
    document.getElementById('moraleFill').style.width = game.morale + '%';
    
    const crewCount = game.crew || 10;
    document.getElementById('crewValue').textContent = crewCount + '人';
    document.getElementById('crewDisplay').textContent = '👥'.repeat(Math.min(crewCount, 5)) + (crewCount > 5 ? ` ×${crewCount}` : '');
    
    const moraleCard = document.querySelector('.resource-card:nth-child(4)');
    if (game.morale <= 20) {
        moraleCard.classList.add('morale-low');
    } else {
        moraleCard.classList.remove('morale-low');
    }
    
    updatePlotProgress(game.plot || {});
    updateShipStatus(game);
}

function updatePlotProgress(plot) {
    const grid = document.getElementById('plotGrid');
    grid.innerHTML = '';
    
    for (const [key, info] of Object.entries(PLOT_INFO)) {
        const value = plot[key] || 0;
        const item = document.createElement('div');
        item.className = 'plot-item';
        item.innerHTML = `
            <div class="plot-icon">${info.icon}</div>
            <div class="plot-name">${info.name}</div>
            <div class="plot-value">${value}</div>
        `;
        grid.appendChild(item);
    }
}

function updateShipStatus(game) {
    const statusEl = document.getElementById('shipInfo');
    let status = '正常';
    let color = '#4facfe';
    
    if (game.morale <= 20 || game.crew <= 3) {
        status = '⚠️ 危机！士气低落或船员不足';
        color = '#ff4444';
    } else if (game.oxygen < 30 || game.food < 30 || game.energy < 30 || game.morale < 40) {
        status = '警告！资源紧缺';
        color = '#ff6b6b';
    } else if (game.oxygen < 50 || game.food < 50 || game.energy < 50 || game.morale < 60) {
        status = '注意：资源中等';
        color = '#f5af19';
    }
    
    statusEl.textContent = '飞船状态：' + status;
    statusEl.style.color = color;
}

function initStarmap() {
    stars = [];
    for (let i = 0; i < 200; i++) {
        stars.push({
            x: Math.random() * 600,
            y: Math.random() * 400,
            size: Math.random() * 2 + 0.5,
            speed: Math.random() * 0.5 + 0.1,
            brightness: Math.random()
        });
    }
}

function animateStarmap() {
    const canvas = document.getElementById('starmap');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#000011';
    ctx.fillRect(0, 0, 600, 400);
    stars.forEach(star => {
        star.x -= star.speed;
        if (star.x < 0) {
            star.x = 600;
            star.y = Math.random() * 400;
        }
        const alpha = 0.3 + Math.sin(Date.now() / 1000 + star.brightness * 10) * 0.3;
        ctx.fillStyle = `rgba(255, 255, 255, ${alpha})`;
        ctx.beginPath();
        ctx.arc(star.x, star.y, star.size, 0, Math.PI * 2);
        ctx.fill();
    });
    drawShip(ctx);
    animationId = requestAnimationFrame(animateStarmap);
}

function drawShip(ctx) {
    shipX += 0.3;
    if (shipX > 650) shipX = -50;
    const shipYOffset = Math.sin(Date.now() / 500) * 5;
    const currentY = shipY + shipYOffset;
    ctx.save();
    ctx.translate(shipX, currentY);
    const gradient = ctx.createLinearGradient(-20, 0, 0, 0);
    gradient.addColorStop(0, 'rgba(255, 100, 0, 0)');
    gradient.addColorStop(1, 'rgba(255, 200, 0, 0.8)');
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.moveTo(-15, 0);
    ctx.lineTo(-25, -8);
    ctx.lineTo(-35 - Math.random() * 10, 0);
    ctx.lineTo(-25, 8);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#4facfe';
    ctx.beginPath();
    ctx.moveTo(15, 0);
    ctx.lineTo(-10, -12);
    ctx.lineTo(-15, 0);
    ctx.lineTo(-10, 12);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#00f2fe';
    ctx.beginPath();
    ctx.arc(5, 0, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
}
