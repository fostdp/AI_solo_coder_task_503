const { run } = require('./framework');
const { registerTests } = require('./core');

console.log('🚀 启动测试套件...');

registerTests();

run().catch(error => {
    console.error('测试运行出错:', error);
    process.exit(1);
});
