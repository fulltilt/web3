#

bun backend/index.js
docker run -p 27017:27017 mongo

Got as far as being able to signup user and create keypairs, login users and allows them to send SOL where signing takes place in the backend using privateKey stored in db (bad practice)
