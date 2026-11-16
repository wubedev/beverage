'use strict';
require('dotenv').config();
const bcrypt = require('bcrypt');
const { query } = require('../conf/db.config');

(async () => {
  const hash = await bcrypt.hash('admin123', 10);
  const { rows } = await query(
    'INSERT INTO users (username, email, password, full_name, role) VALUES ($1, $2, $3, $4, $5) RETURNING user_id',
    ['admin', 'admin@wube.com', hash, 'Wube Admin', 'admin']
  );
  console.log('Admin created, id=' + rows[0].user_id);
  process.exit(0);
})();
