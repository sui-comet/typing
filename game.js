const Game = {
    score: 0, miss: 0, qIdx: 0, kanaIdx: 0, buffer: "", typedLog: "", timeLeft: 0, timerObj: null, currentH: "",
    audioCtx: null,
    gamePool: [],
    usedImages: new Set(), // [追加] 使用済み画像URLを記録するセット

    async init() {
        this.updateRankDisplay();
        this.audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        this.setBgImage('waifu');
    },

    playSound(freq, type, duration) {
        if (!this.audioCtx) return;
        const osc = this.audioCtx.createOscillator();
        const gain = this.audioCtx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, this.audioCtx.currentTime);
        gain.gain.setValueAtTime(0.1, this.audioCtx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.01, this.audioCtx.currentTime + duration);
        osc.connect(gain);
        gain.connect(this.audioCtx.destination);
        osc.start();
        osc.stop(this.audioCtx.currentTime + duration);
    },

    // [修正] 重複をチェックして背景画像をセットする
    async setBgImage(tag = 'waifu') {
        try {
            let url = "";
            let isNew = false;
            let retryCount = 0;

            // 新しい画像が見つかるまで最大5回リトライ
            while (!isNew && retryCount < 5) {
                const res = await fetch(`https://api.waifu.pics/sfw/${tag}`);
                const data = await res.json();
                url = data.url;

                if (!this.usedImages.has(url) && !url.toLowerCase().endsWith('.gif')) {
                    isNew = true;
                    this.usedImages.add(url); // 履歴に追加
                }
                retryCount++;
            }

            if (url) {
                document.body.style.backgroundImage = `url('${url}')`;
            }
        } catch(e) { console.error("BG fetch error"); }
    },

    async getSexyImage() {
        try {
            // フィニッシュ用も重複を避けて取得
            const res = await fetch(`https://api.waifu.pics/sfw/shinobu`); 
            const data = await res.json();
            return data.url;
        } catch(e) { 
            const res = await fetch(`https://api.waifu.pics/sfw/waifu`);
            const data = await res.json();
            return data.url;
        }
    },

    async start() {
        if (this.audioCtx.state === 'suspended') this.audioCtx.resume();
        
        const selectBox = document.getElementById('q-select');
        const numQuestions = selectBox ? parseInt(selectBox.value) : 10;

        // 重複排除ロジック（文章）
        let shuffled = [...Sentences].sort(() => Math.random() - 0.5);
        this.gamePool = [];
        while(this.gamePool.length < numQuestions) {
            this.gamePool = this.gamePool.concat(shuffled);
            shuffled = [...Sentences].sort(() => Math.random() - 0.5);
        }
        this.gamePool = this.gamePool.slice(0, numQuestions);

        // [追加] ゲーム開始時に画像履歴をリセット
        this.usedImages.clear();

        document.getElementById('start-screen').style.display = 'none';
        document.getElementById('result-screen').style.display = 'none';
        document.getElementById('app').style.display = 'block';
        
        this.qIdx = 0; this.score = 0; this.miss = 0;
        this.timeLeft = numQuestions * 12; 
        
        document.getElementById('timer').innerText = `TIME: ${this.timeLeft}`;
        
        if(this.timerObj) clearInterval(this.timerObj);
        this.timerObj = setInterval(() => {
            this.timeLeft--;
            const timerEl = document.getElementById('timer');
            if(timerEl) timerEl.innerText = `TIME: ${this.timeLeft}`;
            if(this.timeLeft <= 0) this.endGame();
        }, 1000);
        
        this.newQuestion();
    },

    newQuestion() {
        if(this.qIdx >= this.gamePool.length) { this.endGame(); return; }
        const q = this.gamePool[this.qIdx];
        this.currentH = q.h; this.kanaIdx = 0; this.buffer = ""; this.typedLog = "";
        
        document.getElementById('q-kanji').innerText = q.k;
        document.getElementById('q-kana').innerText = q.h;
        document.getElementById('current-q').innerText = ++this.qIdx;
        
        // [修正] 画像をセット
        this.setBgImage();
        this.render();
    },

    generateGuide() {
        let guide = "";
        let i = this.kanaIdx;
        while(i < this.currentH.length) {
            let c = this.currentH[i], n = this.currentH[i+1], sub2 = this.currentH.substr(i,2);
            if(c === 'っ' && n) {
                let nextR = (DYNAMIC_MAP[this.currentH.substr(i+1, 2)] || DYNAMIC_MAP[n] || [BASE_MAP[n]])[0];
                guide += nextR ? nextR[0] : ""; i++;
            } else {
                let m2 = DYNAMIC_MAP[sub2];
                if(m2) { guide += m2[0]; i += 2; }
                else { guide += (DYNAMIC_MAP[c] ? DYNAMIC_MAP[c][0] : BASE_MAP[c] || c); i++; }
            }
        }
        return guide;
    },

    render() {
        const guide = this.generateGuide();
        const romajiEl = document.getElementById('q-romaji');
        if(romajiEl) {
            const remainingPart = guide.substring(this.buffer.length);
            const fullLen = this.typedLog.length + this.buffer.length + remainingPart.length;

            if (fullLen > 30) {
                const fontSize = Math.max(1.1, 2.2 - (fullLen - 30) * 0.04);
                romajiEl.style.fontSize = fontSize + "em";
            } else {
                romajiEl.style.fontSize = "2.2em";
            }

            romajiEl.innerHTML = 
                `<span class="hit">${this.typedLog}</span><span style="color:#fff; border-bottom:2px solid yellow">${this.buffer}</span><span class="remaining">${remainingPart}</span>`;
        }
        
        const timerEl = document.getElementById('timer');
        if(timerEl) timerEl.className = "outline";
        
        const scoreEl = document.getElementById('score');
        const missEl = document.getElementById('miss');
        if(scoreEl) scoreEl.innerText = this.score;
        if(missEl) missEl.innerText = this.miss;
    },

    handleInput(key) {
        if (key === "Shift") return;
        let char = this.currentH[this.kanaIdx], next = this.currentH[this.kanaIdx+1], sub2 = this.currentH.substr(this.kanaIdx, 2);
        let matched = false;

        if(char === 'っ' && next && this.buffer === "") {
            let nextR = (DYNAMIC_MAP[this.currentH.substr(this.kanaIdx+1, 2)] || DYNAMIC_MAP[next] || [BASE_MAP[next]])[0];
            if(nextR && nextR[0] === key) { this.typedLog += key; this.kanaIdx++; matched = true; }
        }
        if(!matched) {
            let options = DYNAMIC_MAP[sub2] || DYNAMIC_MAP[char] || (BASE_MAP[char] ? [BASE_MAP[char]] : [char]);
            let isDouble = !!DYNAMIC_MAP[sub2];
            let attempt = this.buffer + key;
            let found = options.find(o => o.startsWith(attempt));
            if(found) {
                if(found === attempt) { this.typedLog += attempt; this.buffer = ""; this.kanaIdx += isDouble ? 2 : 1; }
                else { this.buffer = attempt; }
                matched = true;
            }
        }

        if(matched) {
            this.playSound(600, 'square', 0.05);
            if(this.kanaIdx >= this.currentH.length) { 
                this.score += 100 + (this.timeLeft > 0 ? this.timeLeft : 0); 
                this.newQuestion(); 
            } else {
                this.render();
            }
        } else {
            this.playSound(150, 'sawtooth', 0.1);
            this.miss++; 
            this.score = Math.max(0, this.score - 10);
            const appEl = document.getElementById('app');
            appEl.classList.add('flash');
            setTimeout(() => appEl.classList.remove('flash'), 50);
            this.render();
        }
    },

    async endGame() {
        clearInterval(this.timerObj);
        document.getElementById('app').style.display = 'none';
        
        const resultScreen = document.getElementById('result-screen');
        
        const sexyUrl = await this.getSexyImage();
        if(sexyUrl) {
            document.body.style.backgroundImage = `url('${sexyUrl}')`;
            document.body.style.backgroundPosition = "center center";
        }
        
        document.getElementById('final-score').innerText = this.score;
        document.getElementById('final-miss').innerText = this.miss;
        
        this.saveRanking(this.score);
        resultScreen.style.display = 'flex';
    },

    saveRanking(s) {
        let ranks = JSON.parse(localStorage.getItem('type-chan-rank') || '[]');
        ranks.push({score: s, date: new Date().toLocaleDateString()});
        ranks.sort((a,b) => b.score - a.score);
        localStorage.setItem('type-chan-rank', JSON.stringify(ranks.slice(0, 3)));
    },

    updateRankDisplay() {
        let ranks = JSON.parse(localStorage.getItem('type-chan-rank') || '[]');
        const rankEl = document.getElementById('rank-display');
        if(rankEl) {
            rankEl.innerHTML = ranks.map((r,i) => `<div class="rank-item" style="display:flex; justify-content:space-between;"><span>${i+1}. ${r.score}</span><small>${r.date}</small></div>`).join('') || "No Data";
        }
    }
};

window.onload = () => Game.init();
window.addEventListener('keydown', e => {
    const startScreen = document.getElementById('start-screen');
    const app = document.getElementById('app');
    const resultScreen = document.getElementById('result-screen');

    if (e.key === "Enter") {
        if (startScreen.style.display !== 'none') {
            Game.start();
        } else if (resultScreen.style.display === 'flex') {
            location.reload();
        }
    } else {
        if (app.style.display === 'block') {
            Game.handleInput(e.key);
        }
    }
});