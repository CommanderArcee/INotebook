module.exports = {
  development: {
    dialect: "sqlite",
    storage: "./database.sqlite",
    JWT_SECRET: process.env.JWT_SECRET,
    Email_User: "",
    Email_Password: ""
  }
}