// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import "../contracts/Counterflow.sol";

// Installed at the two token addresses only inside the in-memory EVM.
contract MockToken {
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;

    function mint(address to, uint256 amount) external {
        balanceOf[to] += amount;
    }

    function approve(address spender, uint256 amount) external returns (bool) {
        allowance[msg.sender][spender] = amount;
        return true;
    }

    function transferFrom(address from, address to, uint256 amount) external returns (bool) {
        if (from != msg.sender) {
            if (allowance[from][msg.sender] < amount) return false;
            allowance[from][msg.sender] -= amount;
        }
        balanceOf[from] -= amount;
        balanceOf[to] += amount;
        return true;
    }
}

contract MockManager is IPoolManager {
    enum Fault { None, AlterData, SkipCallback, Repeat, Reenter, Partial, ShortSettlement, NegativeOutput }
    Fault public fault;
    bytes32 public pool;
    address private input;
    address private output;
    uint256 private owed;
    uint256 private due;
    uint256 private checkpoint;

    function setFault(Fault value) external {
        fault = value;
    }

    function unlock(bytes calldata data) external returns (bytes memory result) {
        Counterflow router = Counterflow(msg.sender);
        if (fault == Fault.AlterData) return router.unlockCallback(bytes.concat(data, hex"01"));
        if (fault == Fault.SkipCallback) return abi.encode(100);
        result = router.unlockCallback(data);
        if (fault == Fault.Repeat) router.unlockCallback(data);
        require(owed == 0 && due == 0);
    }

    function swap(PoolKey calldata key, SwapParams calldata params, bytes calldata hookData)
        external returns (int256)
    {
        if (fault == Fault.Reenter) Counterflow(msg.sender).swap(true, 0, 1, 1, block.timestamp);
        require(params.amountSpecified < 0 && hookData.length == 0);
        pool = keccak256(abi.encode(key));
        bool forward = params.zeroForOne;
        input = forward ? key.currency0 : key.currency1;
        output = forward ? key.currency1 : key.currency0;
        owed = uint256(-params.amountSpecified);
        if (fault == Fault.Partial) owed--;
        due = owed * (forward ? 9 : 11) / 10;
        int256 inDelta = -int256(owed);
        int256 outDelta = fault == Fault.NegativeOutput ? int256(-1) : int256(due);
        int256 upper = forward ? inDelta : outDelta;
        int256 lower = forward ? outDelta : inDelta;
        return (upper << 128) | (lower & int256(uint256(type(uint128).max)));
    }

    function sync(address currency) external {
        require(currency == input);
        checkpoint = MockToken(currency).balanceOf(address(this));
    }

    function settle() external payable returns (uint256) {
        uint256 paid = MockToken(input).balanceOf(address(this)) - checkpoint;
        require(paid == owed);
        owed = 0;
        return fault == Fault.ShortSettlement ? paid - 1 : paid;
    }

    function take(address currency, address recipient, uint256 amount) external {
        require(owed == 0 && currency == output && amount == due);
        due = 0;
        require(MockToken(currency).transferFrom(address(this), recipient, amount));
    }
}
