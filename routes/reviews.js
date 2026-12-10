import express from 'express';
import {authenticateUser, authorizeRoles} from '../middleware/authentication.js';
import {
  deleteReview,
  getAllReviews,
  getSingleReview,
  updateReview,
} from '../controllers/reviews.js';

const router = express.Router();

const managerOrAdmin = [authenticateUser, authorizeRoles('manager', 'admin')];

// The list of ALL reviews is for staff. (Reviews of one product are public: GET /products/:id/reviews)
router.get('/', ...managerOrAdmin, getAllReviews);

// One review is public: the same review is already public on its product page.
router.get('/:id', getSingleReview);
// Who may change a review is checked inside the controller,
// because the writer is only known after the review is loaded.
router.patch('/:id', authenticateUser, updateReview);
router.delete('/:id', authenticateUser, deleteReview);

export default router;