class TestRunner {
    constructor() {
        this.tests = [];
        this.passed = 0;
        this.failed = 0;
        this.verbose = process.argv.includes('--verbose');
    }

    describe(name, fn) {
        this.currentSuite = name;
        fn();
    }

    it(name, fn) {
        this.tests.push({
            suite: this.currentSuite,
            name,
            fn
        });
    }

    expect(value) {
        return {
            toBe: (expected) => {
                if (value !== expected) {
                    throw new Error(`Expected ${expected} but got ${value}`);
                }
            },
            toEqual: (expected) => {
                if (JSON.stringify(value) !== JSON.stringify(expected)) {
                    throw new Error(`Expected ${JSON.stringify(expected)} but got ${JSON.stringify(value)}`);
                }
            },
            toBeTruthy: () => {
                if (!value) {
                    throw new Error(`Expected truthy value but got ${value}`);
                }
            },
            toBeFalsy: () => {
                if (value) {
                    throw new Error(`Expected falsy value but got ${value}`);
                }
            },
            toBeGreaterThan: (expected) => {
                if (value <= expected) {
                    throw new Error(`Expected ${value} to be greater than ${expected}`);
                }
            },
            toBeLessThan: (expected) => {
                if (value >= expected) {
                    throw new Error(`Expected ${value} to be less than ${expected}`);
                }
            },
            toBeGreaterThanOrEqual: (expected) => {
                if (value < expected) {
                    throw new Error(`Expected ${value} to be greater than or equal to ${expected}`);
                }
            },
            toBeLessThanOrEqual: (expected) => {
                if (value > expected) {
                    throw new Error(`Expected ${value} to be less than or equal to ${expected}`);
                }
            },
            toContain: (expected) => {
                if (!value.includes(expected)) {
                    throw new Error(`Expected ${value} to contain ${expected}`);
                }
            },
            toHaveLength: (expected) => {
                if (value.length !== expected) {
                    throw new Error(`Expected length ${expected} but got ${value.length}`);
                }
            },
            toBeDefined: () => {
                if (value === undefined) {
                    throw new Error(`Expected value to be defined but got undefined`);
                }
            },
            toBeInstanceOf: (expected) => {
                if (!(value instanceof expected)) {
                    throw new Error(`Expected instance of ${expected.name}`);
                }
            }
        };
    }

    async run() {
        console.log('\n' + '='.repeat(60));
        console.log('🚀 星际航行生命线 - 测试套件');
        console.log('='.repeat(60) + '\n');

        let currentSuite = null;
        
        for (const test of this.tests) {
            if (test.suite !== currentSuite) {
                currentSuite = test.suite;
                console.log(`📦 ${currentSuite}`);
            }

            try {
                await test.fn();
                this.passed++;
                if (this.verbose) {
                    console.log(`  ✅ ${test.name}`);
                }
            } catch (error) {
                this.failed++;
                console.log(`  ❌ ${test.name}`);
                console.log(`     Error: ${error.message}`);
                if (this.verbose && error.stack) {
                    console.log(`     ${error.stack.split('\n').slice(1, 3).join('\n     ')}`);
                }
            }
        }

        console.log('\n' + '='.repeat(60));
        console.log(`📊 测试结果: ${this.passed} 个通过, ${this.failed} 个失败`);
        console.log('='.repeat(60) + '\n');

        if (this.failed > 0) {
            process.exit(1);
        }
    }
}

const runner = new TestRunner();

module.exports = {
    describe: runner.describe.bind(runner),
    it: runner.it.bind(runner),
    expect: runner.expect.bind(runner),
    run: runner.run.bind(runner)
};
