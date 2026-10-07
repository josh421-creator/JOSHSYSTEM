import chalk from "chalk";

const log = {
    info: message => {
        console.log(chalk.blue(`[ JOSH SYSTEM | 📀 ]: ${message}`));
    },
    warn: message => {
        console.log(chalk.yellow(`[ JOSH SYSTEM | ⚠️ ]: ${message}`));
    },
    success: message => {
        console.log(chalk.green(`[ JOSH SYSTEM | ✅ ]: ${message}`));
    },
    error: message => {
        console.log(chalk.red(`[ JOSH SYSTEM | ❌ ]: ${message}`));
    }
};

export default log;
