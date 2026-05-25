const express = require('express');
const cors = require('cors');
const path = require('path');
const app = express();

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const games = new Map();
const leaderboard = [];
let gameCounter = 0;

const CONFIG = {
  MAX_CREW: 50,
  MAX_CREDITS: 1000000,
  MAX_PLOT_VALUE: 100,
  MAX_SCORE: 9007199254740991,
  MIN_MORALE_EFFECT: 0.5,
  MAX_MORALE_EFFECT: 1.5,
  MIN_CREW_EFFECT: 0.5,
  MAX_CREW_EFFECT: 3.0
};

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

class SeededRandom {
  constructor(seed = null) {
    this.seed = seed || Math.floor(Math.random() * 9007199254740991);
    this.initialSeed = this.seed;
  }

  next() {
    this.seed = (this.seed * 9301 + 49297) % 233280;
    return this.seed / 233280;
  }

  range(min, max) {
    return Math.floor(this.next() * (max - min + 1)) + min;
  }

  getSeed() {
    return this.initialSeed;
  }
}

function calculateCrewFactor(crew) {
  const safeCrew = clamp(crew, 1, CONFIG.MAX_CREW);
  const factor = 1 + (safeCrew - 10) * 0.05;
  return clamp(factor, CONFIG.MIN_CREW_EFFECT, CONFIG.MAX_CREW_EFFECT);
}

function calculateMoraleFactor(morale) {
  const safeMorale = clamp(morale, 0, 100);
  const factor = 1 - (100 - safeMorale) * 0.005;
  return clamp(factor, CONFIG.MIN_MORALE_EFFECT, CONFIG.MAX_MORALE_EFFECT);
}

function calculateScore(day, credits) {
  const safeDay = clamp(day, 0, 100000);
  const safeCredits = clamp(credits, 0, CONFIG.MAX_CREDITS);
  const score = safeDay * 100 + safeCredits;
  return clamp(score, 0, CONFIG.MAX_SCORE);
}

function updateGameResource(game, resource, delta, min = 0, max = 100) {
  const current = game[resource] || 0;
  game[resource] = clamp(current + delta, min, max);
}

function updateGamePlot(game, plotChanges) {
  if (!plotChanges) return;
  game.plot = game.plot || initPlot();
  for (const [key, value] of Object.entries(plotChanges)) {
    const current = game.plot[key] || 0;
    game.plot[key] = clamp(current + value, 0, CONFIG.MAX_PLOT_VALUE);
  }
}

const ENDINGS = {
  RESOURCE_EXHAUSTED: {
    id: 'resource_exhausted',
    title: '💀 资源耗尽',
    description: '飞船资源耗尽，船员在星际中永远沉睡...',
    icon: '💀',
    type: 'failure'
  },
  CREW_MUTINY: {
    id: 'crew_mutiny',
    title: '⚔️ 船员叛变',
    description: '士气跌至谷底，船员发动叛变，飞船陷入混乱...',
    icon: '⚔️',
    type: 'failure'
  },
  NEW_HOME: {
    id: 'new_home',
    title: '🌍 发现新家园',
    description: '经过漫长航行，你发现了一颗适合居住的星球！',
    icon: '🌍',
    type: 'success'
  },
  TRADE_EMPIRE: {
    id: 'trade_empire',
    title: '🏪 贸易帝国',
    description: '你的商业头脑让飞船成为星际贸易枢纽！',
    icon: '🏪',
    type: 'success'
  },
  SURVIVOR_LEGEND: {
    id: 'survivor_legend',
    title: '🌟 生存传奇',
    description: '你成功生存了100天以上，成为星际传奇！',
    icon: '🌟',
    type: 'success'
  },
  RESCUE: {
    id: 'rescue',
    title: '🛸 获救',
    description: '友好舰队发现了你，你和船员安全获救！',
    icon: '🛸',
    type: 'success'
  }
};

const EVENTS = [
  {
    id: 'explore_planet',
    title: '发现未知星球',
    description: '探测器发现一颗未知行星，是否派遣探险？',
    weight: 15,
    choices: [
      { text: '派遣探险队', effects: { oxygen: -10, energy: -15, credits: 0 }, plot: { exploration: 2 } },
      { text: '扫描分析', effects: { energy: -5, credits: 0 }, plot: { exploration: 1 } }
    ],
    outcomes: {
      success: { message: '发现丰富资源！', bonus: { credits: 200, food: 20, morale: 10 }, plot: { exploration: 2 } },
      fail: { message: '遭遇太空风暴，飞船受损', penalty: { oxygen: -15, energy: -10, morale: -10 } },
      successRate: 0.6
    }
  },
  {
    id: 'trading_station',
    title: '贸易站',
    description: '前方有贸易站，需要交易？',
    weight: 20,
    choices: [
      { text: '购买物资', effects: { credits: -150, food: 30, oxygen: 20, energy: 20 }, plot: { trade: 2 } },
      { text: '出售货物', effects: { credits: 100, food: -10 }, plot: { trade: 1 } }
    ]
  },
  {
    id: 'asteroid_field',
    title: '小行星带',
    description: '航线穿越小行星带',
    weight: 10,
    choices: [
      { text: '全速前进', effects: { energy: -10 } },
      { text: '绕道', effects: { energy: -5 } }
    ],
    outcomes: {
      success: { message: '安全通过！', bonus: { credits: 50, morale: 5 } },
      fail: { message: '撞击！', penalty: { energy: -20, morale: -15 } },
      successRate: 0.5
    }
  },
  {
    id: 'repair_ship',
    title: '系统故障',
    description: '生命维持系统故障',
    weight: 8,
    choices: [
      { text: '紧急维修', effects: { energy: -15, credits: -30 } },
      { text: '临时修复', effects: { energy: -5 }, risky: true }
    ],
    outcomes: {
      success: { message: '系统恢复正常！', bonus: { morale: 5 } },
      fail: { message: '修复失败，资源大量流失！', penalty: { oxygen: -15, food: -10, morale: -20 } },
      successRate: 0.5
    }
  },
  {
    id: 'rescue_signal',
    title: '求救信号',
    description: '收到求救信号',
    weight: 12,
    choices: [
      { text: '前去救援', effects: { energy: -15 }, plot: { heroism: 2 } },
      { text: '忽略', effects: { morale: -10 }, plot: { cold: 1 } }
    ],
    outcomes: {
      success: { message: '获得丰厚奖励！', bonus: { credits: 250, food: 15, oxygen: 10, morale: 15 }, plot: { rescue: 1 } },
      fail: { message: '遭遇海盗伏击！', penalty: { oxygen: -15, food: -10, morale: -10 } },
      successRate: 0.55
    }
  },
  {
    id: 'supply_drop',
    title: '补给箱',
    description: '发现漂浮的补给箱！',
    weight: 18,
    choices: [
      { text: '收取物资', effects: { oxygen: 15, food: 20, energy: 10, morale: 5 } }
    ]
  },
  {
    id: 'solar_flare',
    title: '太阳耀斑',
    description: '太阳耀斑可提供额外能量',
    weight: 15,
    choices: [
      { text: '收集能量', effects: { energy: 30, morale: 5 } },
      { text: '保持安全距离', effects: {} }
    ]
  },
  {
    id: 'space_station',
    title: '空间站',
    description: '发现友好的空间站',
    weight: 5,
    choices: [
      { text: '请求补给', effects: { oxygen: 25, food: 25, energy: 25, credits: -100, morale: 10 } },
      { text: '友好告别', effects: { credits: 50, morale: 5 }, plot: { diplomacy: 1 } }
    ]
  },
  {
    id: 'crew_conflict',
    title: '船员冲突',
    description: '两名船员发生激烈争吵...',
    weight: 10,
    choices: [
      { text: '严厉惩罚', effects: { morale: -15 }, plot: { authoritarian: 1 } },
      { text: '调解协商', effects: { energy: -5 }, plot: { democratic: 1 } },
      { text: '发放娱乐物资', effects: { credits: -50, morale: 5 } }
    ],
    outcomes: {
      success: { message: '冲突化解，船员关系改善', bonus: { morale: 10 } },
      fail: { message: '冲突升级，士气大跌', penalty: { morale: -20 } },
      successRate: 0.6
    }
  },
  {
    id: 'alien_contact',
    title: '外星信号',
    description: '接收到神秘的外星信号...',
    weight: 5,
    choices: [
      { text: '回应信号', effects: { energy: -10 }, plot: { contact: 2 } },
      { text: '保持沉默', effects: {} }
    ],
    outcomes: {
      success: { message: '友好的外星人赠予科技！', bonus: { energy: 50, credits: 300, morale: 20 }, plot: { discovery: 3 } },
      fail: { message: '信号源是敌对外星人！', penalty: { oxygen: -25, energy: -25, morale: -15 } },
      successRate: 0.4
    }
  },
  {
    id: 'celebration',
    title: '航行纪念日',
    description: '今天是航行10天纪念日，是否举办庆祝？',
    weight: 5,
    choices: [
      { text: '大型庆祝', effects: { food: -15, credits: -30, morale: 20 } },
      { text: '简单庆祝', effects: { food: -5, morale: 8 } },
      { text: '照常工作', effects: { morale: -5 } }
    ]
  },
  {
    id: 'sick_crew',
    title: '船员生病',
    description: '一名船员出现神秘病症...',
    weight: 8,
    choices: [
      { text: '使用珍贵药物', effects: { credits: -100, food: -10, morale: 5 } },
      { text: '隔离观察', effects: { morale: -10 }, risky: true }
    ],
    outcomes: {
      success: { message: '船员康复，士气大振！', bonus: { morale: 15 } },
      fail: { message: '病情扩散，多名船员病倒', penalty: { crew: -2, morale: -30, food: -15 } },
      successRate: 0.5
    }
  }
];

function getCurrentWeekChallenge() {
  const now = new Date();
  const weekNumber = Math.floor(now.getTime() / (7 * 24 * 60 * 60 * 1000));
  return {
    id: `week_${weekNumber}`,
    name: `第 ${weekNumber % 52 + 1} 周挑战`,
    initialState: {
      oxygen: 70,
      food: 60,
      energy: 50,
      crew: 8,
      morale: 60,
      credits: 300
    },
    startDate: new Date(now - (now.getDay() * 24 * 60 * 60 * 1000)).toISOString(),
    description: '资源紧缺模式：在低资源条件下生存！'
  };
}

function checkEnding(game) {
  if (game.oxygen <= 0 || game.food <= 0 || game.energy <= 0) {
    return ENDINGS.RESOURCE_EXHAUSTED;
  }
  
  if (game.morale <= 0 || game.crew <= 1) {
    return ENDINGS.CREW_MUTINY;
  }
  
  if (game.day >= 100) {
    return ENDINGS.SURVIVOR_LEGEND;
  }
  
  const plot = game.plot || {};
  
  if (plot.exploration >= 15 && plot.discovery >= 5) {
    return ENDINGS.NEW_HOME;
  }
  
  if (plot.trade >= 10 && game.credits >= 2000) {
    return ENDINGS.TRADE_EMPIRE;
  }
  
  if (plot.rescue >= 3 && plot.diplomacy >= 3) {
    return ENDINGS.RESCUE;
  }
  
  return null;
}

function initPlot() {
  return {
    exploration: 0,
    trade: 0,
    heroism: 0,
    cold: 0,
    rescue: 0,
    diplomacy: 0,
    authoritarian: 0,
    democratic: 0,
    contact: 0,
    discovery: 0
  };
}

app.get('/api/game/:id', (req, res) => {
  const game = games.get(parseInt(req.params.id));
  if (!game) return res.status(404).json({ error: 'Game not found' });
  res.json(game);
});

app.post('/api/game/new', (req, res) => {
  const mode = req.body.mode || 'normal';
  const challenge = req.body.challenge ? getCurrentWeekChallenge() : null;
  
  gameCounter++;
  const initialState = challenge ? {
    oxygen: clamp(challenge.initialState.oxygen, 0, 100),
    food: clamp(challenge.initialState.food, 0, 100),
    energy: clamp(challenge.initialState.energy, 0, 100),
    crew: clamp(challenge.initialState.crew, 1, CONFIG.MAX_CREW),
    morale: clamp(challenge.initialState.morale, 0, 100),
    credits: clamp(challenge.initialState.credits, 0, CONFIG.MAX_CREDITS)
  } : {
    oxygen: 100,
    food: 100,
    energy: 100,
    crew: 10,
    morale: 100,
    credits: 500
  };
  
  const game = {
    id: gameCounter,
    day: 1,
    ...initialState,
    is_game_over: 0,
    mode,
    challengeId: challenge ? challenge.id : null,
    plot: initPlot(),
    created_at: new Date().toISOString()
  };
  games.set(gameCounter, game);
  res.json(game);
});

app.post('/api/game/:id/advance', (req, res) => {
  const game = games.get(parseInt(req.params.id));
  if (!game || game.is_game_over) return res.status(404).json({ error: 'Invalid game' });
  
  const crewFactor = calculateCrewFactor(game.crew);
  const moraleFactor = calculateMoraleFactor(game.morale);
  
  const baseOxygen = 3 + Math.floor(Math.random() * 3);
  const baseFood = 2 + Math.floor(Math.random() * 2);
  const baseEnergy = 2 + Math.floor(Math.random() * 3);
  const baseMorale = Math.floor(Math.random() * 3) - 2;
  
  const dailyOxygen = Math.ceil(clamp(baseOxygen * crewFactor * moraleFactor, 1, 30));
  const dailyFood = Math.ceil(clamp(baseFood * crewFactor * moraleFactor, 1, 20));
  const dailyEnergy = Math.ceil(clamp(baseEnergy * moraleFactor, 1, 20));
  const dailyMorale = baseMorale;
  
  game.oxygen = clamp(game.oxygen - dailyOxygen, 0, 100);
  game.food = clamp(game.food - dailyFood, 0, 100);
  game.energy = clamp(game.energy - dailyEnergy, 0, 100);
  game.morale = clamp(game.morale + dailyMorale, 0, 100);
  game.day = game.day + 1;
  
  const ending = checkEnding(game);
  if (ending) {
    game.is_game_over = 1;
    game.ending = ending;
    
    if (game.challengeId) {
      leaderboard.push({
        gameId: game.id,
        day: game.day,
        challengeId: game.challengeId,
        score: calculateScore(game.day, game.credits),
        createdAt: new Date().toISOString()
      });
      leaderboard.sort((a, b) => b.score - a.score);
      if (leaderboard.length > 100) leaderboard.length = 100;
    }
  }
  
  games.set(game.id, game);
  res.json({ 
    game, 
    consumption: { oxygen: dailyOxygen, food: dailyFood, energy: dailyEnergy, morale: dailyMorale } 
  });
});

app.post('/api/game/:id/event', (req, res) => {
  const game = games.get(parseInt(req.params.id));
  if (!game || game.is_game_over) return res.status(404).json({ error: 'Invalid game' });
  
  const totalWeight = EVENTS.reduce((sum, event) => sum + event.weight, 0);
  let random = Math.random() * totalWeight;
  let selectedEvent = EVENTS[0];
  
  for (const event of EVENTS) {
    random -= event.weight;
    if (random <= 0) {
      selectedEvent = event;
      break;
    }
  }
  res.json({ event: selectedEvent });
});

app.post('/api/game/:id/choice', (req, res) => {
  const eventId = req.body.eventId;
  const choiceIndex = req.body.choice;
  const game = games.get(parseInt(req.params.id));
  
  if (!game || game.is_game_over) return res.status(404).json({ error: 'Invalid game' });
  
  const event = EVENTS.find(e => e.id === eventId);
  if (!event) return res.status(404).json({ error: 'Event not found' });
  
  const choice = event.choices[choiceIndex];
  if (!choice) return res.status(400).json({ error: 'Invalid choice' });
  
  updateGameResource(game, 'oxygen', choice.effects.oxygen || 0);
  updateGameResource(game, 'food', choice.effects.food || 0);
  updateGameResource(game, 'energy', choice.effects.energy || 0);
  updateGameResource(game, 'morale', choice.effects.morale || 0);
  updateGameResource(game, 'credits', choice.effects.credits || 0, 0, CONFIG.MAX_CREDITS);
  updateGameResource(game, 'crew', choice.effects.crew || 0, 1, CONFIG.MAX_CREW);
  updateGamePlot(game, choice.plot);
  
  let resultMessage = '执行完成';
  
  if (event.outcomes) {
    const successRate = clamp(event.outcomes.successRate || 0.5, 0, 1);
    const isSuccess = Math.random() < successRate;
    
    if (isSuccess && event.outcomes.success) {
      resultMessage = event.outcomes.success.message;
      const bonus = event.outcomes.success.bonus;
      updateGameResource(game, 'oxygen', bonus.oxygen || 0);
      updateGameResource(game, 'food', bonus.food || 0);
      updateGameResource(game, 'energy', bonus.energy || 0);
      updateGameResource(game, 'morale', bonus.morale || 0);
      updateGameResource(game, 'credits', bonus.credits || 0, 0, CONFIG.MAX_CREDITS);
      updateGameResource(game, 'crew', bonus.crew || 0, 1, CONFIG.MAX_CREW);
      updateGamePlot(game, event.outcomes.success.plot);
    } else if (!isSuccess && event.outcomes.fail) {
      resultMessage = event.outcomes.fail.message;
      const penalty = event.outcomes.fail.penalty;
      updateGameResource(game, 'oxygen', penalty.oxygen || 0);
      updateGameResource(game, 'food', penalty.food || 0);
      updateGameResource(game, 'energy', penalty.energy || 0);
      updateGameResource(game, 'morale', penalty.morale || 0);
      updateGameResource(game, 'credits', penalty.credits || 0, 0, CONFIG.MAX_CREDITS);
      updateGameResource(game, 'crew', penalty.crew || 0, 1, CONFIG.MAX_CREW);
    }
  }
  
  const ending = checkEnding(game);
  if (ending) {
    game.is_game_over = 1;
    game.ending = ending;
    
    if (game.challengeId) {
      leaderboard.push({
        gameId: game.id,
        day: game.day,
        challengeId: game.challengeId,
        score: calculateScore(game.day, game.credits),
        createdAt: new Date().toISOString()
      });
      leaderboard.sort((a, b) => b.score - a.score);
      if (leaderboard.length > 100) leaderboard.length = 100;
    }
  }
  
  games.set(game.id, game);
  res.json({ game, result: resultMessage });
});

app.get('/api/challenge/current', (req, res) => {
  const challenge = getCurrentWeekChallenge();
  const topScores = leaderboard
    .filter(entry => entry.challengeId === challenge.id)
    .slice(0, 10);
  res.json({ challenge, leaderboard: topScores });
});

app.get('/api/endings', (req, res) => {
  res.json(ENDINGS);
});

const PORT = 3000;
app.listen(PORT, () => {
  console.log(`星际航行生命线运行在 http://localhost:${PORT}`);
  console.log(`当前挑战: ${getCurrentWeekChallenge().name}`);
});
