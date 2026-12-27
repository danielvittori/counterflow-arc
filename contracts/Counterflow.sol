// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

interface IArcToken {
    function transferFrom(address from, address to, uint256 amount) external returns (bool);
}

/// @dev The two pools use the ERC-20 interface for both currencies, including USDC.
interface IPoolManager {
    struct PoolKey {
        address currency0;
        address currency1;
        uint24 fee;
        int24 tickSpacing;
        address hooks;
    }

    struct SwapParams {
        bool zeroForOne;
        int256 amountSpecified;
        uint160 sqrtPriceLimitX96;
    }

    function unlock(bytes calldata data) external returns (bytes memory);
    function swap(PoolKey calldata key, SwapParams calldata params, bytes calldata hookData)
        external returns (int256);
    function sync(address currency) external;
    function settle() external payable returns (uint256);
    function take(address currency, address recipient, uint256 amount) external;
}

/// @notice Single-hop exact-input USDC/EURC swaps on Arc Testnet and Mainnet through v4.
/// @dev Inputs move from the caller to PoolManager. Outputs go directly to the caller.
contract Counterflow {
    address public constant USDC = 0x3600000000000000000000000000000000000000;
    IPoolManager public constant MANAGER = IPoolManager(0x8366a39CC670B4001A1121B8F6A443A643e40951);

    // Uniswap v4 TickMath bounds, one unit inside the permitted range.
    uint160 private constant LOWER_LIMIT = 4295128740;
    uint160 private constant UPPER_LIMIT = 1461446703485210103287273052203988822378723970341;

    struct Order {
        address trader;
        bool usdcIn;
        uint8 poolIndex;
        uint256 amountIn;
        uint256 minOut;
    }

    // Keep the lock held through settlement, even after consuming the callback.
    bytes32 private constant SETTLING = bytes32(uint256(1));
    bytes32 private pending;

    error WrongChain();
    error SwapInProgress();
    error InvalidCallback();
    error InvalidPool();
    error InvalidAmount();
    error Expired();
    error PartialFill();
    error InsufficientOutput();
    error SettlementFailed();

    event Swapped(address indexed trader, bool usdcIn, uint8 poolIndex, uint256 amountIn, uint256 amountOut);

    constructor() {
        if (block.chainid != 5042 && block.chainid != 5042002) revert WrongChain();
    }

    function EURC() public view returns (address) {
        if (block.chainid == 5042002) return 0x89B50855Aa3bE2F677cD6303Cec089B5F319D72a;
        if (block.chainid == 5042) return 0xbEf5f6d51CB62b58e6A8f77868681825C6fe21c1;
        revert WrongChain();
    }

    /// @param usdcIn True sells USDC. False sells EURC.
    /// @param poolIndex 0 selects the 500 fee tier, 1 selects the 180 fee tier.
    /// @param amountIn Exact input in millionths of the input token.
    /// @param minOut Minimum payment in millionths of the output token.
    /// @param deadline Last acceptable block timestamp in seconds.
    function swap(bool usdcIn, uint8 poolIndex, uint256 amountIn, uint256 minOut, uint256 deadline)
        external returns (uint256 amountOut)
    {
        if (pending != 0) revert SwapInProgress();
        if (poolIndex > 1 || (poolIndex != 0 && block.chainid != 5042)) revert InvalidPool();
        if (amountIn == 0 || amountIn > uint128(type(int128).max) || minOut == 0) revert InvalidAmount();
        if (block.timestamp > deadline) revert Expired();

        bytes memory data = abi.encode(Order(msg.sender, usdcIn, poolIndex, amountIn, minOut));
        pending = keccak256(data);
        bytes memory result = MANAGER.unlock(data);
        if (pending != SETTLING) revert InvalidCallback();
        delete pending;
        amountOut = abi.decode(result, (uint256));
        emit Swapped(msg.sender, usdcIn, poolIndex, amountIn, amountOut);
    }

    /// @dev Only PoolManager may execute the exact order requested by the current caller, once.
    function unlockCallback(bytes calldata data) external returns (bytes memory) {
        if (msg.sender != address(MANAGER) || pending == 0 || pending == SETTLING || pending != keccak256(data)) {
            revert InvalidCallback();
        }
        pending = SETTLING;
        Order memory order = abi.decode(data, (Order));
        uint256 amountOut = _fill(order);
        address input = order.usdcIn ? USDC : EURC();
        MANAGER.sync(input);
        if (!IArcToken(input).transferFrom(order.trader, address(MANAGER), order.amountIn)) revert SettlementFailed();
        if (MANAGER.settle() != order.amountIn) revert SettlementFailed();
        MANAGER.take(order.usdcIn ? EURC() : USDC, order.trader, amountOut);
        return abi.encode(amountOut);
    }

    function _fill(Order memory order) private returns (uint256) {
        IPoolManager.PoolKey memory key = IPoolManager.PoolKey(
            USDC, EURC(), order.poolIndex == 0 ? 500 : 180, order.poolIndex == 0 ? int24(10) : int24(2), address(0)
        );
        IPoolManager.SwapParams memory params = IPoolManager.SwapParams(
            order.usdcIn, -int256(order.amountIn), order.usdcIn ? LOWER_LIMIT : UPPER_LIMIT
        );
        // v4 packs signed currency0 and currency1 deltas into the upper and lower halves.
        int256 delta = MANAGER.swap(key, params, "");
        int128 amount0 = int128(delta >> 128);
        int128 amount1 = int128(delta);
        int128 sold = order.usdcIn ? amount0 : amount1;
        int128 bought = order.usdcIn ? amount1 : amount0;
        if (int256(sold) != -int256(order.amountIn)) revert PartialFill();
        if (bought <= 0 || uint128(bought) < order.minOut) revert InsufficientOutput();
        return uint128(bought);
    }
}
