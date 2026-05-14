const express = require('express');
const cors = require('cors');
const dotenv = require('dotenv');
const connectDB = require('./config/db.js');

dotenv.config();
connectDB();

const app = express();

app.use(cors({ origin: 'https://chimera-frontend.vercel.app/' }));
app.use(express.json());

// Routes (we'll add these next)
app.use('/api/auth', require('./routes/auth.routes.js'));
app.use('/api/sessions', require('./routes/session.routes.js'));
app.use('/api/questions', require('./routes/question.routes.js'));
app.use('/api/stats', require('./routes/stats.routes.js'));

app.get('/', (req, res) => res.json({ message: 'Chimera API running' }));

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => console.log(`Chimera server running on port ${PORT}`));