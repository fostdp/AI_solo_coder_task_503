const http = require('http');

class TestServer {
    constructor(app) {
        this.app = app;
        this.server = null;
        this.port = 0;
    }

    start() {
        return new Promise((resolve, reject) => {
            this.server = http.createServer(this.app);
            this.server.on('error', reject);
            this.server.listen(0, () => {
                this.port = this.server.address().port;
                resolve();
            });
        });
    }

    stop() {
        return new Promise((resolve, reject) => {
            if (this.server) {
                this.server.close((err) => {
                    if (err) reject(err);
                    else resolve();
                });
            } else {
                resolve();
            }
        });
    }

    async request(path, method = 'GET', body = null) {
        return new Promise((resolve, reject) => {
            const options = {
                hostname: 'localhost',
                port: this.port,
                path,
                method,
                headers: {
                    'Content-Type': 'application/json'
                }
            };

            const req = http.request(options, (res) => {
                let data = '';
                res.on('data', (chunk) => data += chunk);
                res.on('end', () => {
                    try {
                        resolve({
                            status: res.statusCode,
                            body: data ? JSON.parse(data) : null
                        });
                    } catch (e) {
                        resolve({
                            status: res.statusCode,
                            body: data
                        });
                    }
                });
            });

            req.setTimeout(5000);
            req.on('error', reject);
            req.on('timeout', () => {
                req.destroy();
                reject(new Error('Request timeout'));
            });

            if (body) {
                const bodyString = JSON.stringify(body);
                req.setHeader('Content-Length', Buffer.byteLength(bodyString));
                req.write(bodyString);
            }
            req.end();
        });
    }
}

module.exports = TestServer;
