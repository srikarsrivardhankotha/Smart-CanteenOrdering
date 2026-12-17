function errorHandler(error, req, res, next) {

    if (res.headersSent) {
        return next(error);
    }

    const status = error.status || 500;

    console.error(
        req.method,
        req.originalUrl,
        error.message
    );

    res.status(status).json({
        success: false,

        error: {
            code: error.code || "INTERNAL_SERVER_ERROR",

            message: status === 500
                ? "Internal server error"
                : error.message
        }
    });
}

module.exports = errorHandler;