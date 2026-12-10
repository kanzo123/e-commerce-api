import express from 'express'
import cookieParser from 'cookie-parser'
import authRouter from './routes/auth.js'
import userRouter from './routes/users.js'
import productRouter from './routes/products.js'
import reviewRouter from './routes/reviews.js'
import notFoundMiddleware from "./middleware/not-found.js";
import errorHandlerMiddleware from "./middleware/error-handler.js";

const app = express();

app.use(express.json());
// Express 5 leaves req.body undefined when a request has no body
app.use((req, res, next) => {
  req.body ??= {};
  next();
});
app.use(cookieParser()); // fills req.cookies from the Cookie header

app.get('/', (req, res) => {
  res.json({ msg: 'E-Commerce API' });
});

app.use('/api/v1/auth', authRouter)
app.use('/api/v1/users', userRouter)
app.use('/api/v1/products', productRouter)
app.use('/api/v1/reviews', reviewRouter)

app.use(notFoundMiddleware)
app.use(errorHandlerMiddleware)

export default app;