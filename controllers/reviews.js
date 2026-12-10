import Review from '../models/Review.js';
import Product from '../models/Product.js';
import User from '../models/User.js';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnauthenticatedError
} from '../errors/index.js';
import { getPagination } from '../utils/pagination.js';
import { toReviewResponse } from '../utils/review-response.js';
import { recalculateProductRating } from '../services/product-rating.js';
import { checkPermissions } from "../utils/check-permissions.js";

// The only fields the writer can change. The writer and the product never
// change after the review is created, so they are not on this list.
const EDITABLE_FIELDS = ['rating', 'title', 'comment'];

export async function createReview(req, res) {
  const productId = req.params.id;

  // The token can be up to 15 minutes old, so its owner may have been deleted since.
  // A review needs a real writer, so we ask the database once. (401 comes before 404:
  // first "who are you?", then "what do you want?")
  if (!(await User.exists({ _id: req.user.userId }))) {
    throw new UnauthenticatedError('Authentication invalid');
  }

  // exists() only asks "is there such a product?" and returns its _id, or null
  if (!(await Product.exists({ _id: productId }))) {
    throw new NotFoundError('Product not found');
  }

  // Only these three come from the client. The writer comes from the token, the product from the URL.
  const { rating, title, comment } = req.body;

  let review;
  try {
    review = await Review.create({
      rating,
      title,
      comment,
      user: req.user.userId,
      product: productId,
    });
  } catch (error) {
    // 11000 = the unique index (product + user) says this user already wrote a review
    if (error.code === 11000) {
      throw new ConflictError('You already reviewed this product');
    }
    throw error;
  }

  await recalculateProductRating(productId); // runs only after the review is saved

  await review.populate('user', 'name'); // so the answer shows the writer's name
  res.status(201).json({ review: toReviewResponse(review) });
}

// Reads one page of the reviews that fit the filter and builds the answer.
async function getReviewPage(filter, { page, limit, skip }) {
  const [reviews, total] = await Promise.all([
    Review.find(filter)
      .sort({ createdAt: -1, _id: -1 }) // newest first (_id breaks ties)
      .skip(skip)
      .limit(limit)
      .populate('user', 'name'),
    Review.countDocuments(filter),
  ]);

  return {
    reviews: reviews.map(toReviewResponse),
    count: reviews.length, // how many are on THIS page
    total,
    page,
    limit,
    totalPages: Math.ceil(total / limit),
  };
}

export async function getProductReviews(req, res) {
  const productId = req.params.id;
  const pagination = getPagination(req.query); // a bad ?page= gives 400 before any database work

  if (!(await Product.exists({_id: productId}))) {
    throw new NotFoundError('Product not found');
  }

  res.status(200).json(await getReviewPage({product: productId}, pagination));
}

// Staff only. Every review in the shop, newest first.
export async function getAllReviews(req, res) {
  const pagination = getPagination(req.query);

  res.status(200).json(await getReviewPage({}, pagination));
}

export async function getSingleReview(req, res) {
  const review = await Review.findById(req.params.id).populate('user', 'name');

  if (!review) {
    throw new NotFoundError('Review not found');
  }

  res.status(200).json({ review: toReviewResponse(review) });
}

export async function updateReview(req, res) {
  // PATCH means partial: change only what was sent
  const updates = {};
  for (const field of EDITABLE_FIELDS) {
    const value = req.body[field]
    if (value !== undefined) {
      updates[field] = value;
    }
  }

  if (Object.keys(updates).length === 0) {
    throw new BadRequestError(`Please provide at least one of: ${EDITABLE_FIELDS.join(', ')}`);
  }

  const review = await Review.findById(req.params.id);

  if (!review) {
    throw new NotFoundError('Review not found');
  }

  // Only the writer edits a review. Not even an admin: an admin can delete a
  // bad review but cannot put new words under the customer's name.
  if (String(review.user) !== req.user.userId) {
    throw new ForbiddenError('Only the writer can edit this review');
  }

  // save() runs the schema rules on the changed fields
  review.set(updates);
  // Ask BEFORE save(): after save(), nothing counts as "modified" anymore
  const ratingChanged = review.isModified('rating');
  await review.save();

  if (ratingChanged) {
    await recalculateProductRating(review.product);
  }

  await review.populate('user', 'name');
  res.status(200).json({ review: toReviewResponse(review) });
}

export async function deleteReview(req, res) {
  const review = await Review.findById(req.params.id);

  if (!review) {
    throw new NotFoundError('Review not found');
  }

  checkPermissions(req.user, review.user);

  await review.deleteOne();

  await recalculateProductRating(review.product);

  res.status(200).json({ msg: 'Review removed' });
}

// the reason we are not using findByIdAndDelete is that it deletes the record
// before we've checked whether the caller is allowed to delete it (checkPermissions).