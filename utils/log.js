import chalk from "chalk";

const log = {
    info: message => {
        console.log(chalk.blue(`[JOSH SYSTEM / INFO] ${message}`));
    },
    warn: message => {
        console.log(chalk.yellow(`[JOSH SYSTEM / WARN] ${message}`));
    },
    success: message => {
        console.log(chalk.green(`[JOSH SYSTEM / READY] ${message}`));
    },
    error: message => {
        console.log(chalk.red(`[JOSH SYSTEM / ERROR] ${message}`));
    }
};

export default log;
