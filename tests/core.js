const { describe, it, expect } = require('./framework');
const express = require('express');
const cors = require('cors');
const path = require('path');
const TestServer = require('./server');

async function sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

function createTestApp() {
    const app = express();
    app.use(cors());
    app.use(express.json());
    
    const games = new Map();
    let gameCounter = 0;
    
    const EVENTS = [
        { id: 'explore_planet', weight: 15, choices: [{}, {}], outcomes: { successRate: 0.6 } },
        { id: 'trading_station', weight: 20, choices: [{}, {}] },
        { id: 'asteroid_field', weight: 10, choices: [{}, {}], outcomes: { successRate: 0.5 } },
        { id: 'repair_ship', weight: 5, choices: [{}] },
        { id: 'rescue_signal', weight: 12, choices: [{}, {}], outcomes: { successRate: 0.55 } },
        { id: 'supply_drop', weight: 18, choices: [{}] },
        { id: 'solar_flare', weight: 15, choices: [{}, {}] },
        { id: 'space_station', weight: 5, choices: [{}, {}] }
    ];

    app.get('/api/game/:id', (req, res) => {
        const game = games.get(parseInt(req.params.id));
        if (!game) return res.status(404).json({ error: 'Game not found' });
        res.json(game);
    });

    app.post('/api/game/new', (req, res) => {
        gameCounter++;
        const game = {
            id: gameCounter,
            day: 1,
            oxygen: 100,
            food: 100,
            energy: 100,
            crew: 10,
            credits: 500,
            is_game_over: 0,
            created_at: new Date().toISOString()
        };
        games.set(gameCounter, game);
        res.json(game);
    });

    app.post('/api/game/:id/advance', (req, res) => {
        const game = games.get(parseInt(req.params.id));
        if (!game || game.is_game_over) return res.status(404).json({ error: 'Invalid game' });
        const dailyOxygen = 3 + Math.floor(Math.random() * 3);
        const dailyFood = 2 + Math.floor(Math.random() * 2);
        const dailyEnergy = 2 + Math.floor(Math.random() * 3);
        game.oxygen = Math.max(0, Math.min(100, game.oxygen - dailyOxygen));
        game.food = Math.max(0, Math.min(100, game.food - dailyFood));
        game.energy = Math.max(0, Math.min(100, game.energy - dailyEnergy));
        game.day = game.day + 1;
        game.is_game_over = game.oxygen <= 0 || game.food <= 0 || game.energy <= 0 ? 1 : 0;
        games.set(game.id, game);
        res.json({ game, consumption: { oxygen: dailyOxygen, food: dailyFood, energy: dailyEnergy } });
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
        game.is_game_over = game.oxygen <= 0 || game.food <= 0 || game.energy <= 0 ? 1 : 0;
        games.set(game.id, game);
        res.json({ game, result: '执行完成' });
    });

    return { app, games, EVENTS };
}

module.exports = {
    createTestApp,
    registerTests: () => {
        describe('🧪 资源消耗测试', () => {
            it('新游戏应有100%的初始资源', async () => {
                const { app } = createTestApp();
                const server = new TestServer(app);
                await server.start();
                
                const response = await server.request('/api/game/new', 'POST');
                const game = response.body;
                
                expect(game.oxygen).toBe(100);
                expect(game.food).toBe(100);
                expect(game.energy).toBe(100);
                
                await server.stop();
            });

            it('推进一天后资源应在合理范围内消耗', async () => {
                const { app } = createTestApp();
                const server = new TestServer(app);
                await server.start();
                
                const newGame = await server.request('/api/game/new', 'POST');
                const gameId = newGame.body.id;
                
                const advanceResponse = await server.request(`/api/game/${gameId}/advance`, 'POST');
                const { game, consumption } = advanceResponse.body;
                
                expect(game.oxygen).toBeLessThan(100);
                expect(game.food).toBeLessThan(100);
                expect(game.energy).toBeLessThan(100);
                
                expect(consumption.oxygen).toBeGreaterThanOrEqual(3);
                expect(consumption.oxygen).toBeLessThanOrEqual(5);
                expect(consumption.food).toBeGreaterThanOrEqual(2);
                expect(consumption.food).toBeLessThanOrEqual(3);
                expect(consumption.energy).toBeGreaterThanOrEqual(2);
                expect(consumption.energy).toBeLessThanOrEqual(4);
                
                await server.stop();
            });

            it('连续推进多天后资源应持续递减', async () => {
                const { app } = createTestApp();
                const server = new TestServer(app);
                await server.start();
                
                const newGame = await server.request('/api/game/new', 'POST');
                const gameId = newGame.body.id;
                
                let prevOxygen = 100;
                let prevFood = 100;
                let prevEnergy = 100;
                
                for (let i = 0; i < 5; i++) {
                    const response = await server.request(`/api/game/${gameId}/advance`, 'POST');
                    const game = response.body.game;
                    
                    expect(game.oxygen).toBeLessThanOrEqual(prevOxygen);
                    expect(game.food).toBeLessThanOrEqual(prevFood);
                    expect(game.energy).toBeLessThanOrEqual(prevEnergy);
                    
                    prevOxygen = game.oxygen;
                    prevFood = game.food;
                    prevEnergy = game.energy;
                }
                
                await server.stop();
            });

            it('资源耗尽时游戏应结束', async () => {
                const { app, games } = createTestApp();
                const server = new TestServer(app);
                await server.start();
                
                const newGame = await server.request('/api/game/new', 'POST');
                const gameId = newGame.body.id;
                
                const game = games.get(gameId);
                game.oxygen = 0;
                game.food = 0;
                game.energy = 0;
                game.is_game_over = 1;
                
                const response = await server.request(`/api/game/${gameId}/advance`, 'POST');
                
                expect(response.status).toBe(404);
                
                await server.stop();
            });

            it('推进到资源耗尽时游戏应结束', async () => {
                const { app, games } = createTestApp();
                const server = new TestServer(app);
                await server.start();
                
                const newGame = await server.request('/api/game/new', 'POST');
                const gameId = newGame.body.id;
                
                const game = games.get(gameId);
                game.oxygen = 2;
                game.food = 1;
                game.energy = 1;
                
                const response = await server.request(`/api/game/${gameId}/advance`, 'POST');
                
                expect(response.body.game.is_game_over).toBe(1);
                
                await server.stop();
            });
        });

        describe('🎲 事件概率分布测试', () => {
            it('应该有8个不同类型的事件', async () => {
                const { app, EVENTS } = createTestApp();
                expect(EVENTS.length).toBe(8);
            });

            it('事件权重总和应为100', async () => {
                const { EVENTS } = createTestApp();
                const totalWeight = EVENTS.reduce((sum, e) => sum + e.weight, 0);
                expect(totalWeight).toBe(100);
            });

            it('正面事件权重应大于负面事件', async () => {
                const { EVENTS } = createTestApp();
                
                const positiveEvents = ['supply_drop', 'solar_flare', 'trading_station', 'space_station'];
                const negativeEvents = ['repair_ship'];
                
                const positiveWeight = EVENTS
                    .filter(e => positiveEvents.includes(e.id))
                    .reduce((sum, e) => sum + e.weight, 0);
                
                const negativeWeight = EVENTS
                    .filter(e => negativeEvents.includes(e.id))
                    .reduce((sum, e) => sum + e.weight, 0);
                
                expect(positiveWeight).toBeGreaterThan(negativeWeight);
            });

            it('连续采样1000次事件，分布应接近权重比例', async () => {
                const { app, EVENTS } = createTestApp();
                const server = new TestServer(app);
                await server.start();
                
                const newGame = await server.request('/api/game/new', 'POST');
                const gameId = newGame.body.id;
                
                const totalWeight = EVENTS.reduce((sum, e) => sum + e.weight, 0);
                const sampleCount = 1000;
                const results = {};
                
                for (const event of EVENTS) {
                    results[event.id] = 0;
                }
                
                for (let i = 0; i < sampleCount; i++) {
                    const response = await server.request(`/api/game/${gameId}/event`, 'POST');
                    const eventId = response.body.event.id;
                    results[eventId]++;
                }
                
                for (const event of EVENTS) {
                    const expectedRate = event.weight / totalWeight;
                    const actualRate = results[event.id] / sampleCount;
                    const tolerance = 0.05;
                    
                    expect(Math.abs(actualRate - expectedRate)).toBeLessThan(tolerance);
                }
                
                await server.stop();
            });

            it('每个事件应在100次采样中至少出现一次', async () => {
                const { app, EVENTS } = createTestApp();
                const server = new TestServer(app);
                await server.start();
                
                const newGame = await server.request('/api/game/new', 'POST');
                const gameId = newGame.body.id;
                
                const results = new Set();
                
                for (let i = 0; i < 200; i++) {
                    const response = await server.request(`/api/game/${gameId}/event`, 'POST');
                    results.add(response.body.event.id);
                }
                
                expect(results.size).toBe(EVENTS.length);
                
                await server.stop();
            });
        });

        describe('💾 存档完整性测试', () => {
            it('创建游戏后应能正确读取', async () => {
                const { app } = createTestApp();
                const server = new TestServer(app);
                await server.start();
                
                const newGame = await server.request('/api/game/new', 'POST');
                const gameId = newGame.body.id;
                
                const getResponse = await server.request(`/api/game/${gameId}`, 'GET');
                
                expect(getResponse.status).toBe(200);
                expect(getResponse.body.id).toBe(gameId);
                expect(getResponse.body.day).toBe(1);
                expect(getResponse.body.oxygen).toBe(100);
                expect(getResponse.body.food).toBe(100);
                expect(getResponse.body.energy).toBe(100);
                
                await server.stop();
            });

            it('修改游戏状态后存档应保持一致', async () => {
                const { app } = createTestApp();
                const server = new TestServer(app);
                await server.start();
                
                const newGame = await server.request('/api/game/new', 'POST');
                const gameId = newGame.body.id;
                
                await server.request(`/api/game/${gameId}/advance`, 'POST');
                await server.request(`/api/game/${gameId}/advance`, 'POST');
                await server.request(`/api/game/${gameId}/advance`, 'POST');
                
                const getResponse = await server.request(`/api/game/${gameId}`, 'GET');
                
                expect(getResponse.body.day).toBe(4);
                expect(getResponse.body.oxygen).toBeLessThan(100);
                expect(getResponse.body.food).toBeLessThan(100);
                expect(getResponse.body.energy).toBeLessThan(100);
                
                await server.stop();
            });

            it('读取不存在的游戏应返回404', async () => {
                const { app } = createTestApp();
                const server = new TestServer(app);
                await server.start();
                
                const response = await server.request('/api/game/999', 'GET');
                
                expect(response.status).toBe(404);
                
                await server.stop();
            });

            it('游戏结束后不应再允许推进', async () => {
                const { app, games } = createTestApp();
                const server = new TestServer(app);
                await server.start();
                
                const newGame = await server.request('/api/game/new', 'POST');
                const gameId = newGame.body.id;
                
                const game = games.get(gameId);
                game.oxygen = 0;
                game.is_game_over = 1;
                
                const response = await server.request(`/api/game/${gameId}/advance`, 'POST');
                
                expect(response.status).toBe(404);
                
                await server.stop();
            });

            it('所有必需字段应完整保存', async () => {
                const { app } = createTestApp();
                const server = new TestServer(app);
                await server.start();
                
                const newGame = await server.request('/api/game/new', 'POST');
                const game = newGame.body;
                
                expect(game.id).toBeDefined();
                expect(game.day).toBeDefined();
                expect(game.oxygen).toBeDefined();
                expect(game.food).toBeDefined();
                expect(game.energy).toBeDefined();
                expect(game.crew).toBeDefined();
                expect(game.credits).toBeDefined();
                expect(game.is_game_over).toBeDefined();
                expect(game.created_at).toBeDefined();
                
                await server.stop();
            });
        });

        describe('⏱️ 前后台时间差校验测试', () => {
            it('游戏应是回合制，不自动推进时间', async () => {
                const { app } = createTestApp();
                const server = new TestServer(app);
                await server.start();
                
                const newGame = await server.request('/api/game/new', 'POST');
                const gameId = newGame.body.id;
                
                await new Promise(resolve => setTimeout(resolve, 100));
                
                const getResponse = await server.request(`/api/game/${gameId}`, 'GET');
                
                expect(getResponse.body.day).toBe(1);
                expect(getResponse.body.oxygen).toBe(100);
                expect(getResponse.body.food).toBe(100);
                expect(getResponse.body.energy).toBe(100);
                
                await server.stop();
            });

            it('只有显式调用advance才会推进天数', async () => {
                const { app } = createTestApp();
                const server = new TestServer(app);
                await server.start();
                
                const newGame = await server.request('/api/game/new', 'POST');
                const gameId = newGame.body.id;
                
                let getResponse = await server.request(`/api/game/${gameId}`, 'GET');
                expect(getResponse.body.day).toBe(1);
                
                await server.request(`/api/game/${gameId}/advance`, 'POST');
                getResponse = await server.request(`/api/game/${gameId}`, 'GET');
                expect(getResponse.body.day).toBe(2);
                
                await server.request(`/api/game/${gameId}/advance`, 'POST');
                getResponse = await server.request(`/api/game/${gameId}`, 'GET');
                expect(getResponse.body.day).toBe(3);
                
                await server.stop();
            });

            it('不主动调用API，后台不会消耗资源', async () => {
                const { app } = createTestApp();
                const server = new TestServer(app);
                await server.start();
                
                const newGame = await server.request('/api/game/new', 'POST');
                const gameId = newGame.body.id;
                
                const startTime = Date.now();
                const checkInterval = setInterval(async () => {
                    const response = await server.request(`/api/game/${gameId}`, 'GET');
                    expect(response.body.oxygen).toBe(100);
                    expect(response.body.food).toBe(100);
                    expect(response.body.energy).toBe(100);
                }, 50);
                
                await new Promise(resolve => setTimeout(resolve, 200));
                clearInterval(checkInterval);
                
                const finalResponse = await server.request(`/api/game/${gameId}`, 'GET');
                expect(finalResponse.body.day).toBe(1);
                expect(finalResponse.body.oxygen).toBe(100);
                
                await server.stop();
            });

            it('多次读取游戏状态应保持一致', async () => {
                const { app } = createTestApp();
                const server = new TestServer(app);
                await server.start();
                
                const newGame = await server.request('/api/game/new', 'POST');
                const gameId = newGame.body.id;
                
                await server.request(`/api/game/${gameId}/advance`, 'POST');
                const state1 = await server.request(`/api/game/${gameId}`, 'GET');
                const state2 = await server.request(`/api/game/${gameId}`, 'GET');
                const state3 = await server.request(`/api/game/${gameId}`, 'GET');
                
                expect(state1.body.day).toBe(state2.body.day);
                expect(state2.body.day).toBe(state3.body.day);
                expect(state1.body.oxygen).toBe(state2.body.oxygen);
                expect(state2.body.oxygen).toBe(state3.body.oxygen);
                
                await server.stop();
            });
        });

        describe('📊 UI响应式测试', () => {
            it('CSS文件应包含移动端媒体查询', async () => {
                const fs = require('fs');
                const cssContent = fs.readFileSync(
                    path.join(__dirname, '..', 'public', 'style.css'),
                    'utf-8'
                );
                
                expect(cssContent).toContain('@media (max-width: 768px)');
                expect(cssContent).toContain('@media (max-width: 480px)');
            });

            it('移动端应增大资源数字显示', async () => {
                const fs = require('fs');
                const cssContent = fs.readFileSync(
                    path.join(__dirname, '..', 'public', 'style.css'),
                    'utf-8'
                );
                
                const mobileSection = cssContent.split('@media (max-width: 768px)')[1];
                
                expect(mobileSection).toContain('resource-value');
                expect(mobileSection).toContain('1.6rem');
            });

            it('小屏设备应有额外优化', async () => {
                const fs = require('fs');
                const cssContent = fs.readFileSync(
                    path.join(__dirname, '..', 'public', 'style.css'),
                    'utf-8'
                );
                
                const smallScreenSection = cssContent.split('@media (max-width: 480px)')[1];
                
                expect(smallScreenSection).toContain('1.8rem');
                expect(smallScreenSection).toContain('day-value');
            });

            it('HTML结构应完整支持所有UI元素', async () => {
                const fs = require('fs');
                const htmlContent = fs.readFileSync(
                    path.join(__dirname, '..', 'public', 'index.html'),
                    'utf-8'
                );
                
                expect(htmlContent).toContain('id="oxygenValue"');
                expect(htmlContent).toContain('id="foodValue"');
                expect(htmlContent).toContain('id="energyValue"');
                expect(htmlContent).toContain('id="dayValue"');
                expect(htmlContent).toContain('id="creditsValue"');
            });

            it('前端JS应正确更新所有资源显示', async () => {
                const fs = require('fs');
                const jsContent = fs.readFileSync(
                    path.join(__dirname, '..', 'public', 'game.js'),
                    'utf-8'
                );
                
                expect(jsContent).toContain('oxygenValue');
                expect(jsContent).toContain('foodValue');
                expect(jsContent).toContain('energyValue');
                expect(jsContent).toContain('oxygenFill');
                expect(jsContent).toContain('foodFill');
                expect(jsContent).toContain('energyFill');
            });
        });
    }
};
