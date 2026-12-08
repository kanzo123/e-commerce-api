import mongoose from 'mongoose';
import Review from '../models/Review.js';
import Product from '../models/Product.js';

// Calculates the rating summary of one product and saves it on the product:
// numOfReviews, and averageRating rounded to one decimal (4.3, not 5).
// Call it after every change to a review (create, edit, delete).
export async function recalculateProductRating(productId) {
  // MongoDB does the maths and sends back ONE small document.
  // aggregate() does not turn a text id into an ObjectId (find() does), so we do it here.
  const [ratingStats] = await Review.aggregate([
    { $match: { product: new mongoose.Types.ObjectId(productId) } },
    {
      $group: {
        _id: null, // null = put all the matching reviews in one single group
        averageRating: { $avg: '$rating' },
        numOfReviews: { $sum: 1 }, // add 1 for every review
      },
    },
  ]);

  // A product with no reviews gives an empty list, so ratingStats is undefined
  const numOfReviews = ratingStats?.numOfReviews ?? 0;
  const averageRating = ratingStats ? Math.round(ratingStats.averageRating * 10) / 10 : 0;

  // timestamps: false -> a new review is not an edit of the product, so updatedAt stays as it is
  await Product.updateOne(
    { _id: productId },
    { averageRating, numOfReviews },
    { timestamps: false }
  );
}